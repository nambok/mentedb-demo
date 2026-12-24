import { SESSIONS, type Exchange } from "../../frontend/src/data/longConversation";
import {
  promptWithHistory,
  promptWithMemories,
  type Prompt,
} from "../../frontend/src/lib/longPrompt";
import { BEDROCK_MODEL_DISPLAY, PRICE_PER_MILLION, callBedrock } from "./bedrock";
import { callTool, uuidFrom, type MentedbAccess } from "./mentedb";

// All visitors read one stored copy. It has an agent and a user of its own, so
// nothing of it reaches another demo and nothing of another demo reaches it.
export const LONG_AGENT_ID = uuidFrom("long-conversation:agent");
export const LONG_USER_ID = uuidFrom("long-conversation:user");
export const LONG_PROJECT = "rindwatch";

const ANSWER_TOKENS = 500;
const SIDE_LIMIT_MS = 45_000;
const MOST_FOLLOW_UPS = 3;
const MOST_QUESTION_CHARS = 400;
const MOST_ANSWER_CHARS = 4000;

export interface RecalledMemory {
  content: string;
  type: string;
  reason: string;
}

/** What MenteDB returns for a message. Reading stores nothing, unlike
 *  process_turn, so the copy stays as it was loaded.
 *  `newSession` is the id of a conversation that starts with this message. */
export async function recall(
  access: MentedbAccess,
  message: string,
  newSession?: string
): Promise<RecalledMemory[]> {
  const found = (await callTool(access, "get_injection_context", {
    query: message,
    message,
    agent_id: LONG_AGENT_ID,
    user_id: LONG_USER_ID,
    project_context: LONG_PROJECT,
    max_items: 10,
    ...(newSession ? { session_id: newSession } : {}),
  })) as {
    memories?: Array<{
      content?: string;
      memory_type?: string;
      reason?: string;
      created_at?: string;
    }>;
  };
  return (found.memories ?? [])
    .filter((m) => m.content?.trim())
    .sort((a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0))
    .map((m) => ({
      content: m.content as string,
      type: m.memory_type ?? "semantic",
      reason: m.reason ?? "relevant",
    }));
}

export interface LongQuestion {
  sessionId: string;
  question: string;
  newConversation: boolean;
  /** The visitor's own questions before this one, with the answer of each side. */
  followsUp: Array<{ question: string; without: string; with: string }>;
}

/** The question, or what is wrong with the request. */
export function readLongQuestion(
  body: Record<string, unknown>,
  validSession: (value: unknown) => value is string
): LongQuestion | string {
  const { session_id: sessionId, new_conversation: newConversation, follows_up: earlier = [] } = body;
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!validSession(sessionId)) return "Missing or invalid session_id";
  if (question.length < 2 || question.length > MOST_QUESTION_CHARS) {
    return `A question of 2 to ${MOST_QUESTION_CHARS} characters is required`;
  }
  if (typeof newConversation !== "boolean") return "new_conversation must be true or false";
  if (!Array.isArray(earlier) || earlier.length > MOST_FOLLOW_UPS) {
    return `follows_up takes at most ${MOST_FOLLOW_UPS} questions`;
  }
  const followsUp: LongQuestion["followsUp"] = [];
  for (const e of earlier as Array<Record<string, unknown> | null>) {
    const fits = (value: unknown, most: number): value is string =>
      typeof value === "string" && value.length <= most;
    if (
      !fits(e?.question, MOST_QUESTION_CHARS) ||
      !e.question.trim() ||
      !fits(e.without, MOST_ANSWER_CHARS) ||
      !fits(e.with, MOST_ANSWER_CHARS)
    ) {
      return "follows_up is not valid";
    }
    followsUp.push({ question: e.question, without: e.without, with: e.with });
  }
  return { sessionId, question, newConversation, followsUp };
}

async function ask(prompt: Prompt) {
  const started = Date.now();
  const answer = await callBedrock(prompt.system, prompt.messages, ANSWER_TOKENS);
  if (!answer.text.trim()) throw new Error("the model returned no text");
  return {
    answer: answer.text,
    input_tokens: answer.inputTokens,
    output_tokens: answer.outputTokens,
    cost_usd:
      (answer.inputTokens * PRICE_PER_MILLION.input + answer.outputTokens * PRICE_PER_MILLION.output) / 1e6,
    model_seconds: (Date.now() - started) / 1000,
  };
}

/** One side of the comparison. If it fails, the other one is still shown. */
async function side<T>(name: string, work: Promise<T>): Promise<T | { error: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("took too long")), SIDE_LIMIT_MS);
  });
  try {
    return await Promise.race([work, late]);
  } catch (err) {
    console.error(`long conversation, ${name}:`, err);
    return { error: "This side did not answer. Please ask again." };
  } finally {
    clearTimeout(timer);
  }
}

export async function answerLongQuestion(access: MentedbAccess, q: LongQuestion) {
  // What was said on this side since the visitor began. A question whose answer
  // failed is left out, there is nothing to continue from.
  const visitor = (which: "without" | "with"): Exchange[] =>
    q.followsUp.filter((e) => e[which].trim()).map((e) => ({ user: e.question, agent: e[which] }));

  const history = q.newConversation ? [] : SESSIONS.flatMap((s) => s.exchanges);
  const current = q.newConversation ? [] : SESSIONS[SESSIONS.length - 1].exchanges;

  const [without, withMemory] = await Promise.all([
    side("without memory", ask(promptWithHistory([...history, ...visitor("without")], q.question))),
    side(
      "with memory",
      (async () => {
        const started = Date.now();
        const opens = q.newConversation && q.followsUp.length === 0;
        const memories = await recall(access, q.question, opens ? `visitor-${q.sessionId}` : undefined);
        const memorySeconds = (Date.now() - started) / 1000;
        const answer = await ask(
          promptWithMemories(
            memories.map((m) => m.content),
            [...current, ...visitor("with")],
            q.question
          )
        );
        return { ...answer, memory_seconds: memorySeconds, memories };
      })()
    ),
  ]);
  return { model: BEDROCK_MODEL_DISPLAY, price_per_million: PRICE_PER_MILLION, without, with: withMemory };
}
