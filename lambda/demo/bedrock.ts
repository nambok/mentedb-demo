import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from "@aws-sdk/client-bedrock-runtime";

const bedrockClient = new BedrockRuntimeClient({ region: "us-east-1" });

const BEDROCK_MODEL_ID = "amazon.nova-lite-v1:0";
export const BEDROCK_MODEL_DISPLAY = "Amazon Nova Lite";

// Public price on demand in us-east-1, in US dollars per million tokens.
export const PRICE_PER_MILLION = { input: 0.06, output: 0.24 };

export interface ModelAnswer {
  text: string;
  /** Tokens as the model counted them. */
  inputTokens: number;
  outputTokens: number;
}

export async function callBedrock(
  systemPrompt: string,
  messages: Array<{ role: string; content: string }>,
  maxTokens = 1024,
  temperature?: number
): Promise<ModelAnswer> {
  const payload = {
    system: [{ text: systemPrompt }],
    messages: messages.map((m) => ({
      role: m.role,
      content: [{ text: m.content }],
    })),
    inferenceConfig: temperature === undefined ? { maxTokens } : { maxTokens, temperature },
  };

  const command = new InvokeModelCommand({
    modelId: BEDROCK_MODEL_ID,
    contentType: "application/json",
    accept: "application/json",
    body: new TextEncoder().encode(JSON.stringify(payload)),
  });

  const response = await bedrockClient.send(command);
  const result = JSON.parse(new TextDecoder().decode(response.body)) as {
    output: { message: { content: Array<{ text?: string }> } };
    usage?: { inputTokens?: number; outputTokens?: number };
  };

  return {
    text: (result.output?.message?.content ?? []).map((b) => b.text ?? "").join(""),
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
  };
}
