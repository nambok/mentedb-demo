import { SESSIONS, type Exchange } from "../../frontend/src/data/longConversation";
import { QUESTIONS } from "../../frontend/src/data/longQuestions";
import {
  promptWithHistory,
  promptWithMemories,
  type ConversationRecord,
  type Prompt,
} from "../../frontend/src/lib/longPrompt";
import { callBedrock } from "./bedrock";
import { LONG_AGENT_ID, LONG_PROJECT, LONG_USER_ID, answerLongQuestion, recall } from "./longConversation";
import { STORY_VERSION, readLoading, writeLoading, type Loading } from "./longRecord";
import { MentedbError, callTool, mentedbRestGet, type MentedbAccess } from "./mentedb";
import { getSecrets } from "./secrets";

// Runs on a schedule. It loads the long conversation into MenteDB message by
// message, the way an agent would while having it, and notes what MenteDB returned
// for each message, which the chart of the page is drawn from. Then it records how
// both sides answer the suggested questions. Out of time, it goes
// on at the next run; with everything loaded, it does nothing. When the text of the
// conversation changes, it forgets the old copy and loads the new one. It touches
// only the agent of this demo.

// A message counts as processed once its memories have stopped growing for this long.
const SETTLE_MS = (Number(process.env.SETTLE_SECONDS) || 12) * 1000;
const MOST_WAIT_MS = 90_000;
const POLL_MS = 3000;
// Kept free at the end of a run, so that no message is cut off in the middle.
const SPARE_MS = 150_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

/** A message and its reply go together, so the second one asked for may be gone. */
async function forget(to: MentedbAccess, id: string): Promise<void> {
  try {
    await callTool(to, "forget_memory", { id, agent_id: LONG_AGENT_ID, user_id: LONG_USER_ID });
  } catch (err) {
    if (!(err instanceof MentedbError && err.status === 404)) throw err;
  }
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
  console.warn(`still not settled after ${MOST_WAIT_MS / 1000} s, going on`);
  return count;
}

const countTokens = async (p: Prompt) => (await callBedrock(p.system, p.messages, 1)).inputTokens;

/** Loads what is missing until `timeLeft` runs low. Returns whether all is loaded. */
export async function loadLong(to: MentedbAccess, timeLeft: () => number): Promise<boolean> {
  const story = SESSIONS.flatMap((s) =>
    s.exchanges.map((exchange, i) => ({ session: s, exchange, current: s.exchanges.slice(0, i) }))
  );
  const found = await readLoading();
  const known = found?.version === STORY_VERSION ? found.record.exchanges : [];
  if (known.length === story.length && known.every((e) => e.stored)) {
    return recordExamples(to, found as Loading, timeLeft);
  }

  let now: Loading;
  const stored = await storedCopy(to);
  const lost = stored.length === 0 && known.some((e) => e.stored);
  if (known.length === 0 || lost) {
    // Whatever is there belongs to an older text, or what was noted is gone.
    console.log(`starting anew, forgetting ${stored.length} memories of an earlier copy`);
    for (const m of stored) {
      if (timeLeft() < SPARE_MS) return false;
      await forget(to, m.id);
    }
    now = { version: STORY_VERSION, step: found?.step ?? 0, record: { exchanges: [] } };
  } else {
    now = found as Loading;
  }

  // Stopped between sending a message and noting it: the store knows if it arrived.
  const { exchanges } = now.record;
  const last = exchanges.at(-1);
  if (last && !last.stored) {
    if (stored.some((m) => m.content === `User: ${story[exchanges.length - 1].exchange.user}`)) last.stored = true;
    else exchanges.pop();
  }

  const soFar: Exchange[] = story.slice(0, exchanges.length).map((t) => t.exchange);
  for (const { session, exchange, current } of story.slice(exchanges.length)) {
    if (timeLeft() < SPARE_MS) return false;
    // What the page asks for later is asked for here: the memories for this
    // message, before the message itself is stored.
    const memories = (await recall(to, exchange.user, current.length === 0 ? session.id : undefined)).map(
      (m) => m.content
    );
    const [without, withMemories] = await Promise.all([
      countTokens(promptWithHistory(soFar, exchange.user)),
      countTokens(promptWithMemories(memories, current, exchange.user)),
    ]);
    const entry: ConversationRecord["exchanges"][number] = {
      memories: memories.length,
      memory_chars: memories.reduce((sum, m) => sum + m.length, 0),
      input_tokens: { without, with: withMemories },
      stored: false,
    };
    exchanges.push(entry);
    const before = await memoriesOf(to, session.id);
    await writeLoading(now);

    await callTool(to, "process_turn", {
      user_message: exchange.user,
      assistant_response: exchange.agent,
      turn_id: exchanges.length,
      project_context: LONG_PROJECT,
      agent_id: LONG_AGENT_ID,
      user_id: LONG_USER_ID,
      session_id: session.id,
      // Tells what "tomorrow" means. The memories themselves carry the time of loading.
      local_time: `${session.date}T10:00:00+02:00`,
    });
    const after = await settled(to, session.id, before);
    entry.stored = true;
    await writeLoading(now);
    soFar.push(exchange);
    console.log(
      `${exchanges.length}/${story.length} ${session.id}: ${entry.memories} memories came back, ${after - before} stored`
    );
  }
  return recordExamples(to, now, timeLeft);
}

/** Lets both sides answer the suggested questions, at the end of the long
 *  conversation and at the start of a new one. One that failed is asked again at
 *  the next run. */
async function recordExamples(to: MentedbAccess, now: Loading, timeLeft: () => number): Promise<boolean> {
  const wanted = [false, true].flatMap((fresh) => QUESTIONS.map((q) => ({ question: q.text, fresh })));
  const examples = (now.record.examples ?? []).filter((e) => QUESTIONS.some((q) => q.text === e.question));
  let all = true;
  for (const { question, fresh } of wanted) {
    if (examples.some((e) => e.question === question && e.new_conversation === fresh)) continue;
    if (timeLeft() < SPARE_MS) return false;
    const answer = await answerLongQuestion(to, {
      sessionId: `example-${Date.now()}`,
      question,
      newConversation: fresh,
      followsUp: [],
    });
    if ("error" in answer.without || "error" in answer.with) {
      all = false;
      continue;
    }
    examples.push({ question, new_conversation: fresh, at: Date.now(), answer });
    now.record.examples = examples;
    await writeLoading(now);
    console.log(`answered${fresh ? ", new conversation" : ""}: ${question}`);
  }
  return all;
}

export const handler = async (_event: unknown, context: { getRemainingTimeInMillis(): number }) => {
  const done = await loadLong(await getSecrets(), () => context.getRemainingTimeInMillis());
  console.log(done ? "the long conversation is loaded" : "out of time, going on at the next run");
};
