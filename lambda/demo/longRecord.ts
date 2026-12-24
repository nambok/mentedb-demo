import { createHash } from "crypto";
import { DynamoDBClient, GetItemCommand, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { SESSIONS } from "../../frontend/src/data/longConversation";
import type { ConversationRecord } from "../../frontend/src/lib/longPrompt";

// How far the long conversation has been loaded into MenteDB, and what came back
// for each of its messages. It lives beside the rate limits, without an end date.

const ddb = new DynamoDBClient({});
const KEY = { pk: { S: "long-conversation" } };
const table = () => process.env.RATE_LIMIT_TABLE ?? "mentedb-demo-rate-limits";

/** Changes with the text, so a new text is loaded anew. */
export const STORY_VERSION = createHash("sha1").update(JSON.stringify(SESSIONS)).digest("hex").slice(0, 16);

export interface Loading {
  version: string;
  /** Raised with every write; two loaders cannot both go on from the same one. */
  step: number;
  record: ConversationRecord;
}

export async function readLoading(): Promise<Loading | null> {
  const { Item } = await ddb.send(
    new GetItemCommand({ TableName: table(), Key: KEY, ConsistentRead: true })
  );
  if (!Item?.record?.S) return null;
  return {
    version: Item.version?.S ?? "",
    step: Number(Item.step?.N ?? 0),
    record: JSON.parse(Item.record.S) as ConversationRecord,
  };
}

/** Fails if somebody else has written since `now` was read. */
export async function writeLoading(now: Loading): Promise<void> {
  await ddb.send(
    new PutItemCommand({
      TableName: table(),
      Item: {
        ...KEY,
        version: { S: now.version },
        step: { N: String(now.step + 1) },
        record: { S: JSON.stringify(now.record) },
      },
      ConditionExpression: "attribute_not_exists(pk) OR step = :step",
      ExpressionAttributeValues: { ":step": { N: String(now.step) } },
    })
  );
  now.step += 1;
}

/** The record for the chart, once every message is in. */
export async function finishedRecord(): Promise<ConversationRecord | null> {
  const loading = await readLoading();
  const messages = SESSIONS.reduce((n, s) => n + s.exchanges.length, 0);
  const { exchanges = [] } = loading?.record ?? {};
  const done =
    loading?.version === STORY_VERSION && exchanges.length === messages && exchanges.every((e) => e.stored);
  return done ? { exchanges } : null;
}
