import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import type { MentedbAccess } from "./mentedb";

const smClient = new SecretsManagerClient({});
let cached: MentedbAccess | null = null;

export async function getSecrets(): Promise<MentedbAccess> {
  if (cached) return cached;
  const secretArn = process.env.SECRET_ARN;
  if (!secretArn) throw new Error("SECRET_ARN env var not set");
  const resp = await smClient.send(new GetSecretValueCommand({ SecretId: secretArn }));
  if (!resp.SecretString) throw new Error("Secret value is empty");
  cached = JSON.parse(resp.SecretString) as MentedbAccess;
  return cached;
}
