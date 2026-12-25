import type { ConversationRecord, LongAnswer } from './longPrompt';
const BASE = '';

export interface ChatRequest {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  session_id: string;
  mode: 'with_memory' | 'without_memory';
  /** One per conversation, so the engine can tell when a new one starts. */
  conversation_id: string;
}

export interface ChatResponse {
  response: string;
  model: string;
  /** Tokens the model was sent, as it counted them. */
  input_tokens: number;
  memories_used: Array<{
    content: string;
    type: string;
    /** Why the engine sent it, when it says so. */
    reason: string | null;
  }>;
  turn_id: number;
}

export interface Memory {
  id: string;
  content: string;
  memory_type: string;
  tags: string[];
  health: number;
  created_at: number;
  /** Whose memory it is in the "Two people" demo, null when it is shared. */
  person: string | null;
  /** Earlier facts this one replaced, as the engine recorded it. */
  replaces: Array<{ id: string; content: string }>;
}

async function readError(res: Response, fallback: string): Promise<Error> {
  const body = await res.json().catch(() => null);
  return new Error(body?.error || fallback);
}

export async function sendChat(req: ChatRequest): Promise<ChatResponse> {
  const res = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    throw await readError(res, 'Something went wrong. Please try again.');
  }
  return res.json();
}

export async function resetSession(sessionId: string): Promise<void> {
  await fetch(`${BASE}/api/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId }),
  });
}

export async function seedPersona(sessionId: string, persona: string): Promise<void> {
  const res = await fetch(`${BASE}/api/seed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, persona }),
  });
  if (!res.ok) throw await readError(res, 'The example memories could not be loaded.');
}

/** The facts of this session, newest first. With `after`, facts newer than that
 *  also say which earlier ones they replaced. */
export async function getMemories(
  sessionId: string,
  opts: { after?: number; signal?: AbortSignal } = {}
): Promise<Memory[]> {
  const params = new URLSearchParams({ session_id: sessionId, limit: '100' });
  if (opts.after !== undefined) params.set('after', String(opts.after));
  const res = await fetch(`${BASE}/api/memories?${params}`, { signal: opts.signal });
  if (!res.ok) throw await readError(res, 'The memories could not be read.');
  const data = await res.json();
  return data.memories || [];
}

// --- Two people, one agent ---

export type PersonId = 'maya' | 'tom';

export interface ReceivedMemory {
  id: string | null;
  content: string;
  type: string;
  reason?: string | null;
  owner: PersonId | 'shared' | null;
}

export interface PeopleAnswer {
  response: string;
  model: string;
  memories: ReceivedMemory[];
}

export async function askAs(sessionId: string, person: PersonId, message: string): Promise<PeopleAnswer> {
  const res = await fetch(`${BASE}/api/people/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, person, message }),
  });
  if (!res.ok) throw await readError(res, 'Something went wrong. Please try again.');
  return res.json();
}

export async function shareFact(sessionId: string): Promise<{ content: string }> {
  const res = await fetch(`${BASE}/api/people/share`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!res.ok) throw await readError(res, 'The shared fact could not be saved.');
  return res.json();
}

// --- Graph explorer ---

export interface GraphNodeT {
  id: string;
  content: string;
  memory_type: string;
  tags: string[];
  health?: number;
  /** Microseconds since 1970, 0 when the engine did not say. */
  created_at: number;
  /** One of the demo's own starting facts. */
  example: boolean;
  /** Saved from this conversation; null when the engine did not say. */
  yours: boolean | null;
}

/** Who told the shared graph this one, in a visitor's words. */
export const whoseIs = (n: GraphNodeT) =>
  n.example ? 'example' : n.yours ? 'yours' : n.yours === false ? 'from a visitor' : '';

export interface GraphEdgeT {
  source: string;
  target: string;
  type: string;
  weight: number;
}

export interface ExploreResponse {
  recalled: Array<{
    content: string;
    id: string | null;
    memory_type?: string;
    /** Whether the answer rests on it, as the model says; null when it did not. */
    used: boolean | null;
  }>;
  response?: string | null;
  /** The message only asked. */
  question?: boolean;
  nodes: GraphNodeT[];
  edges: GraphEdgeT[];
  /** False when the engine's list could not be read this time. */
  listed: boolean;
}

declare global {
  interface Window {
    /** Asked for by the HTML of the graph page, see pages.ts. */
    earlyGraph?: Promise<ExploreResponse | null>;
  }
}

/** The graph the page has already asked for, once. */
export async function earlyGraph(): Promise<ExploreResponse | null> {
  const early = window.earlyGraph;
  delete window.earlyGraph;
  return (await early) ?? null;
}

/** Run arbitrary text through the real engine: extract, store, relate, recall.
 *  Returns what was recalled plus the session's full graph afterward. */
export async function explore(
  sessionId: string,
  text: string,
  turnId: number,
  conversationId?: string
): Promise<ExploreResponse> {
  const res = await fetch(`${BASE}/api/explore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, text, turn_id: turnId, conversation_id: conversationId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Explore failed' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

// --- Agent file demo ---

export interface AgentFileRule {
  content: string;
  type: string;
  reason: string;
}

export interface AgentFileSide {
  answer: string;
  /** Tokens as the model counted them. */
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  model_seconds: number;
}

/** The same task answered twice, with the whole file and with only the rules
 *  memory delivered. Either side can fail without the other. */
export interface AgentFileAskResponse {
  model: string;
  price_per_million: { input: number; output: number };
  /** Null when the rules could not be looked up. */
  rules: AgentFileRule[] | null;
  whole: AgentFileSide | { error: string };
  memory: (AgentFileSide & { memory_seconds: number }) | { error: string };
}

export interface IngestStatus {
  status: 'running' | 'done' | 'failed' | 'unknown';
  report?: {
    candidates?: number;
    stored?: number;
    deduplicated?: number;
    trigger_tagged?: number;
    sections?: number;
    parsed_by?: string;
    error?: string;
  } | null;
}

export async function ingestAgentFile(
  sessionId: string,
  content: string
): Promise<{ job_id: string; file_tokens: number }> {
  const res = await fetch(`${BASE}/api/agent-file/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, content }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Ingest failed' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function agentFileStatus(jobId: string): Promise<IngestStatus> {
  const res = await fetch(`${BASE}/api/agent-file/status?job_id=${encodeURIComponent(jobId)}`);
  if (!res.ok) return { status: 'unknown' };
  return res.json();
}

export async function askAgentFile(req: {
  session_id: string;
  prompt: string;
  preset?: string;
  /** The pasted file. The server keeps no copy of it. */
  file?: string;
}): Promise<AgentFileAskResponse> {
  const res = await fetch(`${BASE}/api/agent-file/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Ask failed' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export interface JudgedSide {
  followed: boolean;
  /** Words from the answer, null when it says nothing about the rule. */
  proof: string | null;
}

/** What a model thinks of the two answers. It does not know which is which. */
export interface Judgement {
  model: string;
  scores: { whole: number; memory: number };
  rules: Array<{ rule: string; whole: JudgedSide; memory: JudgedSide }>;
  difference: string;
}

export async function judgeAgentFile(
  req: { prompt: string; preset?: string; file?: string; answers: { whole: string; memory: string } },
  signal: AbortSignal
): Promise<Judgement> {
  const res = await fetch(`${BASE}/api/agent-file/judge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    signal,
  });
  if (!res.ok) throw await readError(res, 'The comparison by a model did not come through. Both answers still stand.');
  return res.json();
}

// --- One long conversation ---

export type { LongAnswer, LongMemorySide, LongSide } from './longPrompt';

/** What has been recorded while the conversation was loaded, or null if that has
 *  not begun. */
export async function longRecord(signal: AbortSignal): Promise<ConversationRecord | null> {
  const res = await fetch(`${BASE}/api/long/record`, { signal });
  if (!res.ok) throw await readError(res, 'The recorded numbers did not come through.');
  return ((await res.json()) as { record: ConversationRecord | null }).record;
}

export async function askLong(
  req: {
    session_id: string;
    question: string;
    new_conversation: boolean;
    follows_up: Array<{ question: string; without: string; with: string }>;
  },
  signal: AbortSignal
): Promise<LongAnswer> {
  const res = await fetch(`${BASE}/api/long/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    signal,
  });
  if (!res.ok) throw await readError(res, 'Something went wrong. Please try again.');
  return res.json();
}
