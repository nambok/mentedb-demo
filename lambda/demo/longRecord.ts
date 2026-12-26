import { createHash } from "crypto";
import { DynamoDBClient, GetItemCommand, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { SESSIONS } from "../../frontend/src/data/longConversation";
import type { ConversationRecord } from "../../frontend/src/lib/longPrompt";

// How far the long conversation has been loaded into MenteDB, and what came back
// for each of its messages. It lives beside the rate limits, without an end date.

const ddb = new DynamoDBClient({});
const KEY = { pk: { S: "long-conversation" } };
const table = () => process.env.RATE_LIMIT_TABLE ?? "mentedb-demo-rate-limits";

/** Raise it to load the same text again, when a new engine should be recorded. */
const RECORDING = 2;

/** Changes with the text and the recording, so either is loaded anew. */
export const STORY_VERSION = createHash("sha1").update(`${RECORDING} ${JSON.stringify(SESSIONS)}`).digest("hex").slice(0, 16);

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

/** What the page shows: every message that is in, and the recorded answers. */
export async function publicRecord(): Promise<ConversationRecord | null> {
  const loading = await readLoading();
  if (loading?.version !== STORY_VERSION) return null;
  const { exchanges, examples } = loading.record;
  return { exchanges: exchanges.filter((e) => e.stored), examples };
}
