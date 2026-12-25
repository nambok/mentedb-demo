import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as route53Targets from "aws-cdk-lib/aws-route53-targets";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as iam from "aws-cdk-lib/aws-iam";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as path from "path";
import { Construct } from "constructs";

export interface DemoStackProps extends cdk.StackProps {
  stage: string;
}

export class DemoStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: DemoStackProps) {
    super(scope, id, props);

    const prefix = `mentedb-${props.stage}`;

    // --- DNS (import existing hosted zone + wildcard cert) ---
    const hostedZoneId = process.env.HOSTED_ZONE_ID;
    if (!hostedZoneId) {
      throw new Error("HOSTED_ZONE_ID environment variable is required");
    }
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(
      this,
      "HostedZone",
      {
        hostedZoneId,
        zoneName: "mentedb.com",
      }
    );

    const certArn = process.env.WILDCARD_CERT_ARN;
    if (!certArn) {
      throw new Error("WILDCARD_CERT_ARN environment variable is required");
    }
    const certificate = acm.Certificate.fromCertificateArn(
      this,
      "WildcardCert",
      certArn
    );

    // --- Secrets Manager ---
    const apiSecrets = new secretsmanager.Secret(this, "DemoApiSecrets", {
      secretName: `${prefix}/demo/api-keys`,
      description: "MenteDB API key for demo (no Anthropic key needed — uses Bedrock via IAM)",
    });

    // --- Rate Limit Table ---
    const rateLimitTable = new dynamodb.Table(this, "DemoRateLimit", {
      tableName: `${prefix}-demo-rate-limit`,
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      timeToLiveAttribute: "ttl",
    });

    // --- Lambda ---
    const demoDomain =
      props.stage === "prod"
        ? "https://demo.mentedb.com"
        : "http://localhost:5173";

    const repoRoot = path.resolve(__dirname, "../..");

    const demoFn = new nodejs.NodejsFunction(this, "DemoApiFunction", {
      functionName: `${prefix}-demo-api`,
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.X86_64,
      entry: path.join(repoRoot, "lambda/demo/index.ts"),
      projectRoot: repoRoot,
      depsLockFilePath: path.join(repoRoot, "lambda/demo/package-lock.json"),
      handler: "handler",
      memorySize: 512,
      timeout: cdk.Duration.seconds(60),
      environment: {
        SECRET_ARN: apiSecrets.secretArn,
        RATE_LIMIT_TABLE: rateLimitTable.tableName,
        MENTEDB_API_URL: "https://api.mentedb.com",
        ALLOWED_ORIGIN: demoDomain,
      },
      bundling: {
        minify: true,
        sourceMap: true,
        target: "node22",
        format: nodejs.OutputFormat.ESM,
        mainFields: ["module", "main"],
        externalModules: ["@aws-sdk/*"],
        // The agent files of the comparison are part of the function.
        loader: { ".md": "text" },
      },
    });

    apiSecrets.grantRead(demoFn);
    rateLimitTable.grantReadWriteData(demoFn);

    // Retention cleanup: the demo account holds only ephemeral showcase data,
    // so trim anything past the retention window every hour. Without this it
    // accumulates duplicate pinned memories that flood every session's recall.
    new events.Rule(this, "DemoCleanupSchedule", {
      ruleName: `${prefix}-demo-cleanup`,
      schedule: events.Schedule.rate(cdk.Duration.hours(1)),
      targets: [new targets.LambdaFunction(demoFn)],
    });

    // Grant Bedrock invoke permission (Amazon Nova Lite — no marketplace subscription needed)
    demoFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["bedrock:InvokeModel"],
        resources: [
          `arn:aws:bedrock:*::foundation-model/amazon.nova-lite-v1:0`,
        ],
      })
    );

    // Loads the long conversation into MenteDB, once, over as many runs as it
    // takes. Afterwards a run reads one row and stops. A run ends before the
    // next one starts.
    const loadLongFn = new nodejs.NodejsFunction(this, "LoadLongFunction", {
      functionName: `${prefix}-demo-load-long`,
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.X86_64,
      entry: path.join(repoRoot, "lambda/demo/loadLong.ts"),
      projectRoot: repoRoot,
      depsLockFilePath: path.join(repoRoot, "lambda/demo/package-lock.json"),
      handler: "handler",
      memorySize: 256,
      timeout: cdk.Duration.minutes(14),
      retryAttempts: 0,
      environment: {
        SECRET_ARN: apiSecrets.secretArn,
        RATE_LIMIT_TABLE: rateLimitTable.tableName,
      },
      bundling: {
        minify: true,
        sourceMap: true,
        target: "node22",
        format: nodejs.OutputFormat.ESM,
        mainFields: ["module", "main"],
        externalModules: ["@aws-sdk/*"],
      },
    });
    apiSecrets.grantRead(loadLongFn);
    rateLimitTable.grantReadWriteData(loadLongFn);
    loadLongFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["bedrock:InvokeModel"],
        resources: [`arn:aws:bedrock:*::foundation-model/amazon.nova-lite-v1:0`],
      })
    );
    new events.Rule(this, "LoadLongSchedule", {
      ruleName: `${prefix}-demo-load-long`,
      schedule: events.Schedule.rate(cdk.Duration.minutes(15)),
      targets: [new targets.LambdaFunction(loadLongFn, { retryAttempts: 0 })],
    });

    const fnUrl = demoFn.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      invokeMode: lambda.InvokeMode.BUFFERED,
      cors: {
        allowedOrigins: [demoDomain],
        allowedMethods: [
          lambda.HttpMethod.POST,
          lambda.HttpMethod.GET,
        ],
        allowedHeaders: ["content-type"],
        maxAge: cdk.Duration.hours(1),
      },
    });

    // --- S3 ---
    const demoBucket = new s3.Bucket(this, "DemoBucket", {
      bucketName: `${prefix}-demo-frontend`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const oac = new cloudfront.S3OriginAccessControl(this, "DemoOAC", {
      signing: cloudfront.Signing.SIGV4_ALWAYS,
    });

    // --- CloudFront ---
    const demoDomainName =
      props.stage === "prod" ? "demo.mentedb.com" : `demo-${props.stage}.mentedb.com`;

    const securityHeaders = new cloudfront.ResponseHeadersPolicy(
      this,
      "DemoSecurityHeaders",
      {
        securityHeadersBehavior: {
          strictTransportSecurity: {
            accessControlMaxAge: cdk.Duration.days(365),
            includeSubdomains: true,
            override: true,
          },
          contentTypeOptions: { override: true },
          frameOptions: {
            frameOption: cloudfront.HeadersFrameOption.DENY,
            override: true,
          },
        },
      }
    );

    // The build writes one HTML file per page. Runs for pages only, not for the API.
    const pageRewrite = new cloudfront.Function(this, "DemoPageRewrite", {
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri.length > 1 && uri.endsWith('/')) {
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: 'https://${demoDomainName}/' + uri.split('/').filter(Boolean).join('/') } }
    };
  }
  if (uri !== '/' && !uri.includes('.')) request.uri = uri + '.html';
  return request;
}
      `),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });

    // Tells the API the address of the visitor, over anything the visitor sent.
    const visitorAddress = new cloudfront.Function(this, "DemoVisitorAddress", {
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  event.request.headers['x-visitor-address'] = { value: event.viewer.ip };
  return event.request;
}
      `),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });

    const distribution = new cloudfront.Distribution(this, "DemoDistribution", {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(demoBucket, {
          originAccessControl: oac,
        }),
        viewerProtocolPolicy:
          cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: securityHeaders,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        functionAssociations: [
          { function: pageRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
        ],
      },
      additionalBehaviors: {
        "/api/*": {
          origin: new origins.FunctionUrlOrigin(fnUrl, {
            readTimeout: cdk.Duration.seconds(60),
          }),
          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy:
            cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          functionAssociations: [
            { function: visitorAddress, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
          ],
        },
      },
      domainNames: [demoDomainName],
      certificate,
      defaultRootObject: "index.html",
      // S3 answers 403 for a file that does not exist. 404.html opens the list
      // of demos. These rules also hold for the API, whose callers only look at
      // whether the status is a success.
      errorResponses: [403, 404].map((httpStatus) => ({
        httpStatus,
        responseHttpStatus: 404,
        responsePagePath: "/404.html",
        ttl: cdk.Duration.seconds(0),
      })),
    });

    // --- Route53 ---
    new route53.ARecord(this, "DemoAliasRecord", {
      zone: hostedZone,
      recordName: demoDomainName,
      target: route53.RecordTarget.fromAlias(
        new route53Targets.CloudFrontTarget(distribution)
      ),
    });

    // --- Outputs ---
    new cdk.CfnOutput(this, "DistributionDomainName", {
      value: distribution.distributionDomainName,
    });
    new cdk.CfnOutput(this, "BucketName", {
      value: demoBucket.bucketName,
    });
    new cdk.CfnOutput(this, "FunctionUrl", {
      value: fnUrl.url,
    });
    new cdk.CfnOutput(this, "SecretArn", {
      value: apiSecrets.secretArn,
    });
  }
}
