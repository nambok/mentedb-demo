// Loads the long conversation into MenteDB, message by message, the way an agent
// would while having it, and records what MenteDB returned for each message. The
// chart of the page is drawn from that record.
//
//   MENTEDB_API_URL=... MENTEDB_API_KEY=... npm run load:long -- [--measure] [--fresh]
//
//   --measure  also lets the model count the input tokens of both sides, which
//              needs AWS credentials with access to Bedrock. Without it the chart
//              shows estimates and says so.
//   --fresh    forgets the stored copy of this demo first and loads it again.
//
// Stopped halfway, it goes on where it was. It touches only the agent of this demo.

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SESSIONS, type Exchange } from "../../../frontend/src/data/longConversation";
import {
  promptWithHistory,
  promptWithMemories,
  type ConversationRecord,
  type Prompt,
} from "../../../frontend/src/lib/longPrompt";
import { callBedrock } from "../bedrock";
import { LONG_AGENT_ID, LONG_PROJECT, LONG_USER_ID, recall } from "../longConversation";
import { callTool, mentedbRestGet, type MentedbAccess } from "../mentedb";

const RECORD = fileURLToPath(
  new URL("../../../frontend/src/data/longConversationRecord.json", import.meta.url)
);
// A message counts as processed once its memories have stopped growing for this long.
const SETTLE_MS = (Number(process.env.SETTLE_SECONDS) || 15) * 1000;
const MOST_WAIT_MS = 3 * 60_000;
const POLL_MS = 3000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function access(): MentedbAccess {
  const { MENTEDB_API_KEY, MENTEDB_API_URL } = process.env;
  if (!MENTEDB_API_KEY || !MENTEDB_API_URL) {
    fail("Set MENTEDB_API_URL and MENTEDB_API_KEY in the environment.");
  }
  return { MENTEDB_API_KEY, MENTEDB_API_URL: MENTEDB_API_URL.replace(/\/+$/, "") };
}

const readRecord = (): ConversationRecord =>
  existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, "utf8")) : { exchanges: [] };

function save(record: ConversationRecord) {
  writeFileSync(`${RECORD}.tmp`, JSON.stringify(record, null, 2) + "\n");
  renameSync(`${RECORD}.tmp`, RECORD);
}

interface Stored {
  id: string;
  agent_id: string;
  content: string;
}

/** Every memory of this demo's agent, raw messages included. */
async function storedCopy(to: MentedbAccess): Promise<Stored[]> {
  const found: Stored[] = [];
  let after = "";
  do {
    const page = (await mentedbRestGet(
      to,
      `/api/memories/export?limit=1000${after ? `&after=${encodeURIComponent(after)}` : ""}`
    )) as { memories?: Stored[]; next?: string | null };
    found.push(...(page.memories ?? []).filter((m) => m.agent_id === LONG_AGENT_ID));
    after = page.next ?? "";
  } while (after);
  return found;
}

async function memoriesOf(to: MentedbAccess, session: string): Promise<number> {
  const { sessions = [] } = (await mentedbRestGet(to, "/api/memories/sessions")) as {
    sessions?: Array<{ session_id: string; memories: number }>;
  };
  return sessions.find((s) => s.session_id === session)?.memories ?? 0;
}

/** Storing goes on behind the answer: wait until nothing more arrives. */
async function settled(to: MentedbAccess, session: string, before: number): Promise<number> {
  const started = Date.now();
  let count = before;
  let changed = started;
  while (Date.now() - started < MOST_WAIT_MS) {
    await wait(POLL_MS);
    const now = await memoriesOf(to, session);
    if (now !== count) {
      count = now;
      changed = Date.now();
    } else if (count !== before && Date.now() - changed >= SETTLE_MS) {
      return count;
    }
  }
  console.warn(`  still not settled after ${MOST_WAIT_MS / 1000} s, going on`);
  return count;
}

const countTokens = async (p: Prompt) => (await callBedrock(p.system, p.messages, 1)).inputTokens;

async function main() {
  const flags = new Set(process.argv.slice(2));
  for (const f of flags) if (f !== "--measure" && f !== "--fresh") fail(`Unknown option ${f}`);
  const measure = flags.has("--measure");
  const to = access();

  const story = SESSIONS.flatMap((s) =>
    s.exchanges.map((exchange, i) => ({ session: s, exchange, i, current: s.exchanges.slice(0, i) }))
  );
  if (measure) await callBedrock("Say ok.", [{ role: "user", content: "ok" }], 1);

  if (flags.has("--fresh")) {
    const old = await storedCopy(to);
    console.log(`forgetting ${old.length} memories of this demo`);
    for (const m of old) {
      await callTool(to, "forget_memory", { id: m.id, agent_id: LONG_AGENT_ID, user_id: LONG_USER_ID });
    }
    rmSync(RECORD, { force: true });
  }

  const record = readRecord();
  const stored = await storedCopy(to);
  const done = record.exchanges.filter((e) => e.stored).length;
  if (done === 0 && record.exchanges.length === 0 && stored.length > 0) {
    fail(`${stored.length} memories are stored but there is no record of loading them. Run with --fresh.`);
  }
  if (done > 0 && stored.length === 0) {
    fail("The record says part of it is loaded, but nothing is stored there. Run with --fresh.");
  }
  if (measure && record.exchanges.some((e) => !e.input_tokens)) {
    fail("The first part was loaded without --measure. Go on without it, or run with --fresh.");
  }

  // Stopped between sending a message and noting it: the store knows if it arrived.
  const last = record.exchanges[record.exchanges.length - 1];
  if (last && !last.stored) {
    const { exchange } = story[record.exchanges.length - 1];
    if (stored.some((m) => m.content === `User: ${exchange.user}`)) {
      last.stored = true;
      save(record);
    } else {
      record.exchanges.pop();
    }
  }

  const soFar: Exchange[] = story.slice(0, record.exchanges.length).map((t) => t.exchange);
  for (const turn of story.slice(record.exchanges.length)) {
    const { session, exchange, i, current } = turn;
    // What the page asks for later is asked for here: the memories for this
    // message, before the message itself is stored.
    const memories = (await recall(to, exchange.user, i === 0 ? session.id : undefined)).map((m) => m.content);
    const entry: ConversationRecord["exchanges"][number] = {
      memories: memories.length,
      memory_chars: memories.reduce((sum, m) => sum + m.length, 0),
      stored: false,
    };
    if (measure) {
      const [without, withMemories] = await Promise.all([
        countTokens(promptWithHistory(soFar, exchange.user)),
        countTokens(promptWithMemories(memories, current, exchange.user)),
      ]);
      entry.input_tokens = { without, with: withMemories };
    }
    record.exchanges.push(entry);
    save(record);

    const before = await memoriesOf(to, session.id);
    await callTool(to, "process_turn", {
      user_message: exchange.user,
      assistant_response: exchange.agent,
      turn_id: record.exchanges.length,
      project_context: LONG_PROJECT,
      agent_id: LONG_AGENT_ID,
      user_id: LONG_USER_ID,
      session_id: session.id,
      // Tells what "tomorrow" means. The memories themselves carry the time of loading.
      local_time: `${session.date}T10:00:00+02:00`,
    });
    const now = await settled(to, session.id, before);
    entry.stored = true;
    save(record);
    soFar.push(exchange);
    console.log(
      `${record.exchanges.length}/${story.length} ${session.id}: ${entry.memories} memories came back, ${now - before} stored`
    );
  }
  console.log(`Loaded. The record is ${RECORD}, commit it with the page.`);
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
