import {
  DynamoDBClient,
  UpdateItemCommand,
} from "@aws-sdk/client-dynamodb";
import { AGENT_FILE_PRESETS, agentFilePrompt } from "./agentFiles";
import { BEDROCK_MODEL_DISPLAY, PRICE_PER_MILLION, callBedrock } from "./bedrock";
import { judgeAnswers } from "./judge";
import { LONG_AGENT_ID, answerLongQuestion, readLongQuestion } from "./longConversation";
import { publicRecord } from "./longRecord";
import { callTool, mentedbRestGet, uuidFrom, type MentedbAccess } from "./mentedb";
import { getSecrets } from "./secrets";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ChatRequest {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  session_id: string;
  mode: "with_memory" | "without_memory";
  conversation_id?: string;
}

interface ResetRequest {
  session_id: string;
}

interface PeopleAskRequest {
  session_id?: unknown;
  person?: unknown;
  message?: unknown;
}

interface SeedRequest {
  session_id: string;
  persona: "developer" | "student" | "pm";
}

interface MemoryContext {
  id?: string;
  content: string;
  memory_type?: string;
  created_at?: string | number;
  reason?: string;
}

interface LambdaFunctionUrlEvent {
  requestContext: {
    http: { method: string; path: string; sourceIp: string };
    timeEpoch: number;
  };
  headers: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
}

interface LambdaResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

type Secrets = MentedbAccess;

const ddbClient = new DynamoDBClient({});

// ---------------------------------------------------------------------------
// CORS / origin helpers
// ---------------------------------------------------------------------------

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? "*";
const RATE_LIMIT_TABLE = process.env.RATE_LIMIT_TABLE ?? "mentedb-demo-rate-limits";
const MAX_REQUESTS_PER_HOUR = 500;

function corsHeaders(origin?: string): Record<string, string> {
  const allowed =
    ALLOWED_ORIGIN === "*"
      ? "*"
      : origin && ALLOWED_ORIGIN.split(",").includes(origin)
        ? origin
        : ALLOWED_ORIGIN.split(",")[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Content-Type": "application/json",
  };
}

function respond(
  statusCode: number,
  body: unknown,
  origin?: string
): LambdaResponse {
  return {
    statusCode,
    headers: corsHeaders(origin),
    body: JSON.stringify(body),
  };
}

// ---------------------------------------------------------------------------
// Rate limiting (DynamoDB)
// ---------------------------------------------------------------------------

async function checkRateLimit(
  ip: string,
  bucket = "ip",
  max = MAX_REQUESTS_PER_HOUR
): Promise<boolean> {
  const key = `${bucket}#${ip}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const windowStart = nowSec - 3600;
  const ttl = nowSec + 3600;

  // Atomic increment; creates item if missing
  try {
    const result = await ddbClient.send(
      new UpdateItemCommand({
        TableName: RATE_LIMIT_TABLE,
        Key: { pk: { S: key } },
        UpdateExpression:
          "SET #cnt = if_not_exists(#cnt, :zero) + :one, #ttl = :ttl, #win = if_not_exists(#win, :win)",
        ConditionExpression:
          "attribute_not_exists(#win) OR #win >= :windowStart",
        ExpressionAttributeNames: {
          "#cnt": "request_count",
          "#ttl": "ttl",
          "#win": "window_start",
        },
        ExpressionAttributeValues: {
          ":zero": { N: "0" },
          ":one": { N: "1" },
          ":ttl": { N: String(ttl) },
          ":win": { N: String(nowSec) },
          ":windowStart": { N: String(windowStart) },
        },
        ReturnValues: "ALL_NEW",
      })
    );

    const count = parseInt(
      result.Attributes?.request_count?.N ?? "0",
      10
    );
    return count <= max;
  } catch {
    // If the window expired, reset and allow
    await ddbClient.send(
      new UpdateItemCommand({
        TableName: RATE_LIMIT_TABLE,
        Key: { pk: { S: key } },
        UpdateExpression:
          "SET #cnt = :one, #ttl = :ttl, #win = :win",
        ExpressionAttributeNames: {
          "#cnt": "request_count",
          "#ttl": "ttl",
          "#win": "window_start",
        },
        ExpressionAttributeValues: {
          ":one": { N: "1" },
          ":ttl": { N: String(ttl) },
          ":win": { N: String(nowSec) },
        },
      })
    );
    return true;
  }
}

// ---------------------------------------------------------------------------
// MenteDB helpers
// ---------------------------------------------------------------------------

// Deterministic agent id per demo session: with agent scoped retrieval on
// the platform, each browser session only recalls its own memories plus
// shared ones, so visitors stop seeing each other's test data.
function agentIdFor(sessionId: string): string {
  return uuidFrom(sessionId);
}

// The two people of the "Two people, one agent" demo. Both talk to the agent of
// their browser session; each has a user id of their own within it.
const PEOPLE = { maya: "Maya", tom: "Tom" } as const;
type Person = keyof typeof PEOPLE;

function isPerson(value: unknown): value is Person {
  return typeof value === "string" && Object.hasOwn(PEOPLE, value);
}

// The engine knows a conversation by its session_id: a new one starts with what
// matters most about the user and what was done last. The browser session stays
// the owner of the memories, whatever conversation they come from.
function conversationFor(sessionId: string, conversationId: unknown): string {
  return validSession(conversationId) ? `demo-${sessionId}-${conversationId}` : `demo-${sessionId}`;
}

function validSession(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9-]{8,64}$/.test(value);
}

function userIdFor(sessionId: string, person: Person): string {
  return uuidFrom(`${sessionId}:user:${person}`);
}

// Raw turns and the example requests a standing rule is found by are working
// material of the engine, not facts about anybody.
function isWorkingMaterial(tags: string[] | undefined): boolean {
  return (tags ?? []).some(
    (t) => t === "turn" || t === "conversation-turn" || t.startsWith("mode-exemplar")
  );
}

// process_turn names types the way the engine does ("AntiPattern"), the memory
// list the way the API does ("anti_pattern"). The page knows only the latter.
function typeName(type: string | undefined): string {
  return (type ?? "unknown").replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
}

// Agents whose memories every visitor reads and no request may change: the preset
// agent files and the long conversation. They are loaded from outside.
const SHARED_AGENTS_ONLY_READ_BY = "get_injection_context";

function isSharedAgent(agentId: unknown): boolean {
  return (
    agentId === LONG_AGENT_ID ||
    Object.values(AGENT_FILE_PRESETS).some((p) => agentIdFor(p.agent_key) === agentId)
  );
}

async function mentedbToolCall(
  secrets: Secrets,
  toolName: string,
  args: Record<string, unknown>
): Promise<unknown> {
  if (toolName !== SHARED_AGENTS_ONLY_READ_BY && isSharedAgent(args.agent_id)) {
    throw new Error(`${toolName} refused: this agent is shared by all visitors`);
  }
  return callTool(secrets, toolName, args);
}

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------

// Recall can surface several near-identical episodic turns (the demo gets
// replayed on the same session, and cleanup is capped), which made the activity
// feed show the same memory many times over. Collapse by trimmed content so the
// feed and the prompt show each memory once.
function dedupeByContent<T extends { content?: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = (item.content ?? "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

// The same words for both sides of the chat, so only the memories differ.
const CHAT_STYLE = [
  "You are a helpful assistant in a chat.",
  "Answer the message itself, in at most 110 words. Say the most useful thing first.",
  "When the user only tells you something, confirm it in one or two sentences and add at most one remark that matters for them.",
  "No general tips nobody asked for, no closing phrases, no headings, and no code unless the user asks for code.",
  "Do not invent facts about the user. Do not say that something was done which nobody told you.",
];

/** What was recalled, for a prompt: one line each, with the time it was learned. */
function memoryLines(memories: MemoryContext[]): string {
  if (!memories.length) return "(none)";
  return memories
    .map((m) => {
      const at = Number(m.created_at) / 1000;
      const learned = at > 0 ? `[${new Date(at).toISOString().slice(0, 19).replace("T", " ")}] ` : "";
      return `- ${learned}${m.content}`;
    })
    .join("\n");
}

async function handleChat(
  body: ChatRequest,
  secrets: Secrets
): Promise<LambdaResponse & { _origin?: string }> {
  const { messages, session_id, mode } = body;

  if (!messages?.length || !session_id || !mode) {
    return respond(400, { error: "Missing required fields: messages, session_id, mode" });
  }

  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const turnId = messages.filter((m) => m.role === "user").length;

  let memoriesUsed: MemoryContext[] = [];
  let systemPrompt: string;

  if (mode === "with_memory") {
    // Recall and store in one call. Without the memory service the chat goes on,
    // and says so instead of pretending that nothing is known.
    let turnResult: { context?: MemoryContext[] } = {};

    // Trailing-turn pattern: this call stores the previous exchange (last
    // user message pairs with the assistant reply it produced) and recalls
    // context for the new message. One process_turn per turn, half the
    // latency and storage of the old call-before-and-after design.
    const prevAssistantMsg =
      [...messages].reverse().find((m) => m.role === "assistant")?.content ?? "";
    try {
      turnResult = (await mentedbToolCall(secrets, "process_turn", {
        user_message: lastUserMsg,
        assistant_response: prevAssistantMsg.slice(0, 500),
        turn_id: turnId,
        project_context: `demo-${session_id}`,
        agent_id: agentIdFor(session_id),
        session_id: conversationFor(session_id, body.conversation_id),
      })) as typeof turnResult;
    } catch (err) {
      console.error("process_turn failed:", err);
      return respond(502, { error: "The memory service did not answer. Please try again." });
    }

    memoriesUsed = dedupeByContent(Array.isArray(turnResult.context) ? turnResult.context : []);
    // The platform answers first and stores behind the answer, so what this turn
    // saves or replaces is not in here; the page reads it from /api/memories.
    systemPrompt = [
      ...CHAT_STYLE,
      "You remember this user from earlier conversations. What you remember is below, with the time it was learned.",
      "Use what bears on the message, and name it, so the answer fits this user and not anybody.",
      "When the user asks what to use or do, start from what they already have and what went wrong for them before.",
      "If two memories disagree, the one learned later holds. If the message corrects a memory, the message holds.",
      "Never say that you remember something that is neither below nor in this conversation.",
      '"The user" in a memory is the person you are talking to.',
      "",
      "Memories:",
      memoryLines(memoriesUsed),
    ].join("\n");
  } else {
    systemPrompt = CHAT_STYLE.join("\n");
  }

  const reply = await callBedrock(systemPrompt, messages);

  return respond(200, {
    response: reply.text,
    model: BEDROCK_MODEL_DISPLAY,
    input_tokens: reply.inputTokens,
    memories_used: memoriesUsed.map((m) => ({
      content: m.content ?? "",
      type: typeName(m.memory_type),
      reason: m.reason ?? null,
    })),
    turn_id: turnId,
    mode,
  });
}

async function handleReset(
  body: ResetRequest,
  _secrets: Secrets
): Promise<LambdaResponse> {
  const { session_id } = body;
  if (!session_id) {
    return respond(400, { error: "Missing session_id" });
  }

  // No-op: each browser session uses its own project_context (demo-{session_id})
  // so memories are already isolated. No need to delete globally.
  return respond(200, { ok: true });
}

interface ListedMemory {
  memory_id?: string;
  user_id?: string;
  agent_id?: string;
  content?: string;
  memory_type?: string;
  tags?: string[];
  health?: number;
  created_at?: string;
  provenance?: { session_id?: string | null } | null;
}

interface Replaced {
  id: string;
  content: string;
}

async function replacedBy(id: string, agentId: string, secrets: Secrets): Promise<Replaced[]> {
  const hood = (await mentedbRestGet(
    secrets,
    `/api/graph/neighborhood?id=${encodeURIComponent(id)}&depth=1`
  )) as { edges?: Array<{ source: string; target: string; type: string }> };
  const old = new Set(
    (hood.edges ?? []).filter((e) => e.type === "supersedes" && e.source === id).map((e) => e.target)
  );
  if (!old.size) return [];
  const listed = (await mentedbRestGet(
    secrets,
    `/api/memories?agent_id=${agentId}&limit=100`
  )) as { memories?: ListedMemory[] };
  return (listed.memories ?? [])
    .filter((m) => m.memory_id && old.has(m.memory_id) && !isWorkingMaterial(m.tags))
    .map((m) => ({ id: m.memory_id as string, content: m.content ?? "" }));
}

async function handleMemories(
  queryParams: Record<string, string | undefined> | undefined,
  secrets: Secrets
): Promise<LambdaResponse> {
  const sessionId = queryParams?.["session_id"];
  if (!sessionId) {
    return respond(400, { error: "Missing session_id query parameter" });
  }

  try {
    const limit = Math.min(parseInt(queryParams?.["limit"] ?? "50", 10) || 50, 100);
    const cursor = queryParams?.["cursor"] ?? "";
    const search = queryParams?.["search"] ?? "";

    const agentId = agentIdFor(sessionId);
    const params = new URLSearchParams();
    params.set("limit", String(limit));
    if (cursor) params.set("cursor", cursor);
    if (search) params.set("search", search);
    // Scope the feed to this browser session's memories, matching how they
    // are stored; without this the feed showed every session's memories.
    params.set("agent_id", agentId);
    // Facts that no longer hold are never recalled, so they are not listed.
    params.set("only_valid", "true");

    const result = (await mentedbRestGet(secrets, `/api/memories?${params.toString()}`)) as {
      memories?: ListedMemory[];
      [k: string]: unknown;
    };
    const owners = new Map<string, Person>(
      (Object.keys(PEOPLE) as Person[]).map((p) => [userIdFor(sessionId, p), p])
    );
    const seen = new Set<string>();
    const memories = [];
    for (const m of Array.isArray(result.memories) ? result.memories : []) {
      if (!m.memory_id || isWorkingMaterial(m.tags)) continue;
      // The same words of two people are two memories.
      const key = `${m.user_id}|${(m.content ?? "").trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      memories.push({
        id: m.memory_id,
        content: m.content ?? "",
        memory_type: m.memory_type ?? "semantic",
        tags: m.tags ?? [],
        health: m.health ?? 1,
        created_at: Number(m.created_at) || 0,
        person: owners.get(m.user_id ?? "") ?? null,
        replaces: [] as Replaced[],
      });
    }

    // With `after`, say which earlier facts the newer ones replaced. Only links
    // the engine recorded count, nothing is guessed from the wording.
    const after = Number(queryParams?.["after"] ?? NaN);
    if (Number.isFinite(after)) {
      const fresh = memories.filter((m) => m.created_at > after).slice(0, 8);
      const freshIds = new Set(fresh.map((m) => m.id));
      await Promise.allSettled(
        fresh.map(async (m) => {
          m.replaces = (await replacedBy(m.id, agentId, secrets)).filter((o) => !freshIds.has(o.id));
        })
      );
    }
    return respond(200, { memories, next_cursor: result.next_cursor ?? null });
  } catch (err) {
    console.error("Memories fetch error:", err);
    return respond(500, { error: "Failed to fetch memories" });
  }
}

// ---------------------------------------------------------------------------
// Graph explorer: one call that ingests arbitrary text through the real engine
// and returns what the page needs: what was recalled, the answer, and the graph (nodes
// and typed edges) after the turn.
// ---------------------------------------------------------------------------

interface GraphNode {
  id: string;
  content: string;
  memory_type: string;
  tags: string[];
  health?: number;
  /** Microseconds since 1970, 0 when not known. */
  created_at: number;
  /** One of our own starting facts, not something a visitor said. */
  example: boolean;
  /** Written by the conversation that asks, as the engine recorded it; null when
   *  it did not say. */
  yours: boolean | null;
}

interface ExploreEdge {
  source: string;
  target: string;
  type: string;
  weight: number;
}

// Starting facts for the SHARED graph explorer space, stored when it is empty and
// shown as examples. They are about a made up team, in words few visitors would use
// about themselves: a visitor's own fact must not be taken for a fact about the
// team, or replace one. How they relate, and what replaces what, is left to the
// engine.
const GRAPH_SEEDS: Array<{ content: string; memory_type: string; tags: string[] }> = [
  { content: "The team deploys every Friday afternoon and Sarah reviews each release", memory_type: "procedural", tags: ["team", "deploys"] },
  { content: "TaskPilot runs on a single server in Frankfurt", memory_type: "semantic", tags: ["taskpilot", "hosting"] },
  { content: "TaskPilot moved from the server in Frankfurt to AWS in Dublin", memory_type: "correction", tags: ["taskpilot", "hosting"] },
  { content: "Max is a golden retriever who loves to swim", memory_type: "semantic", tags: ["pets"] },
  { content: "Standup happens at 9:30 on Tuesdays in the Denver office", memory_type: "semantic", tags: ["team", "schedule"] },
  { content: "The Denver office has forty desks and hosts the platform team", memory_type: "semantic", tags: ["offices"] },
  { content: "The staging environment runs in eu-west-1 behind a feature flag", memory_type: "semantic", tags: ["infra"] },
  { content: "The design system pairs an emerald accent with dark zinc surfaces", memory_type: "semantic", tags: ["design"] },
];
const GRAPH_SEED_TEXTS = new Set(GRAPH_SEEDS.map((s) => s.content));

// The relations of one memory, remembered for a short while: every visitor asks
// for the same graph, and the links of a settled memory rarely change. Links of a
// new memory are written a moment after it, so those are looked up again.
const HOOD_SETTLED_MS = 60_000;
const HOOD_NEW_MS = 2_000;
const HOOD_PARALLEL = 10;
const hoods = new Map<string, { at: number; edges: ExploreEdge[] }>();

async function relationsOf(nodes: GraphNode[], secrets: Secrets): Promise<ExploreEdge[]> {
  const now = Date.now();
  for (const [id, h] of hoods) if (now - h.at > RETENTION_HOURS * 3_600_000) hoods.delete(id);
  const due = nodes.filter((n) => {
    const known = hoods.get(n.id);
    const isNew = now - n.created_at / 1000 < 120_000;
    return !known || now - known.at > (isNew ? HOOD_NEW_MS : HOOD_SETTLED_MS);
  });
  const next = async (): Promise<void> => {
    for (let n = due.pop(); n; n = due.pop()) {
      try {
        const hood = (await mentedbRestGet(
          secrets,
          `/api/graph/neighborhood?id=${encodeURIComponent(n.id)}&depth=1`
        )) as { edges?: ExploreEdge[] };
        hoods.set(n.id, {
          at: now,
          edges: (hood.edges ?? []).map(({ source, target, type, weight }) => ({ source, target, type, weight })),
        });
      } catch (err) {
        console.error("reading the relations of a memory failed:", err);
      }
    }
  };
  await Promise.all(Array.from({ length: HOOD_PARALLEL }, next));

  // Only links between memories of this space, so nothing of another shows.
  const ids = new Set(nodes.map((n) => n.id));
  const edges = new Map<string, ExploreEdge>();
  for (const n of nodes) {
    for (const e of hoods.get(n.id)?.edges ?? []) {
      if (ids.has(e.source) && ids.has(e.target)) edges.set(`${e.source}|${e.target}|${e.type}`, e);
    }
  }
  return [...edges.values()];
}

/** Everybody writes into this graph, so the answer has to know whose fact it is. */
function whoSaid(node: GraphNode | undefined): string {
  if (node?.example) return "example fact of this demo";
  if (node?.yours) return "said by this visitor";
  return node?.yours === false ? "said by another visitor" : "it is not known who said it";
}

async function exploreAnswer(
  message: string,
  facts: Array<{ content: string; by: string }>
): Promise<{ answer: string; used: number[] | null }> {
  const { text } = await callBedrock(
    [
      "You answer for a memory that many visitors share. Below are the facts it recalled for this message, with who said them.",
      "If the visitor tells you something, confirm it in one plain sentence. If a fact below is about the same thing, say how the two go together.",
      "If the visitor asks something, answer from the facts below and nothing else, with their exact names, numbers and dates.",
      "Name every fact below that answers the question, not only the first one.",
      "The visitor asks about themself with I, my or our. A fact another visitor said is not theirs, and an example fact is about the example team: use it if it fits, and say whose it is.",
      "If no fact below answers the question, say in one sentence that this memory does not hold it. Never guess.",
      "At most two short sentences, in plain words, without markdown.",
      "",
      'Answer with JSON only: {"answer":"your sentences","used":[numbers of the facts your answer rests on]}',
      "",
      "Facts:",
      facts.map((f, i) => `${i + 1}. ${f.content} (${f.by})`).join("\n") || "(none)",
    ].join("\n"),
    [{ role: "user", content: message }],
    300,
    0
  );
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  try {
    const said = JSON.parse(json) as { answer?: unknown; used?: unknown };
    if (typeof said.answer !== "string" || !said.answer.trim()) throw new Error("no answer in it");
    const used = (Array.isArray(said.used) ? said.used : [])
      .map((n) => Number(n) - 1)
      .filter((i) => Number.isInteger(i) && i >= 0 && i < facts.length);
    return { answer: said.answer.trim().slice(0, 400), used };
  } catch {
    // Plain words instead of JSON are still an answer; which facts it used is not known.
    const plain = text.replace(/[{}"]/g, "").trim();
    if (!plain) throw new Error("the model said nothing");
    return { answer: plain.slice(0, 400), used: null };
  }
}

async function handleExplore(
  body: { session_id?: string; text?: string; turn_id?: number; conversation_id?: string },
  secrets: Secrets
): Promise<LambdaResponse> {
  const { session_id, text } = body;
  if (!session_id) {
    return respond(400, { error: "Missing session_id" });
  }
  if (text && text.length > 600) {
    return respond(400, { error: "Text too long (max 600 characters)" });
  }

  const agentId = agentIdFor(session_id);
  const project = `demo-${session_id}`;
  const conversation = conversationFor(session_id, body.conversation_id);

  // 1. Run the text through the real pipeline in one engine call: recall now,
  // extraction, contradiction detection and storage behind the answer.
  // With no text this is a fetch-only call: skip the turn and just return
  // the session's current graph (the explorer's initial load).
  let turn: {
    context?: Array<{ id?: string; content?: string; memory_type?: string }>;
  } = {};
  if (text && text.trim()) {
    try {
      turn = (await mentedbToolCall(secrets, "process_turn", {
        user_message: text.trim(),
        assistant_response: "",
        turn_id: body.turn_id ?? 1,
        project_context: project,
        agent_id: agentId,
        session_id: conversation,
      })) as typeof turn;
    } catch (err) {
      console.error("explore process_turn failed:", err);
      return respond(502, { error: "Memory engine unavailable" });
    }
  }

  // 2. The session's graph after the turn: this space's memories only
  // (agent scoped), raw turn captures excluded so the graph shows facts.
  // The shared explorer space self-seeds when found empty (first visitor
  // after the cleanup), so the graph always has something to relate to.
  // The platform lists memories with a memory_id field; normalize to the id
  // the graph client keys nodes by, and drop anything without one. An
  // undefined id here is what made force-graph collapse every node into one.
  const listNodes = async (): Promise<GraphNode[]> => {
    const listed = (await mentedbRestGet(
      secrets,
      `/api/memories?agent_id=${agentId}&exclude_tag=turn&limit=100`
    )) as { memories?: Array<ListedMemory & { id?: string }> };
    const raw = Array.isArray(listed.memories) ? listed.memories : [];
    const seen = new Set<string>();
    const out: GraphNode[] = [];
    for (const m of raw) {
      const id = m.memory_id ?? m.id;
      if (!id || seen.has(id) || isWorkingMaterial(m.tags)) continue;
      seen.add(id);
      out.push({
        id,
        content: m.content ?? "",
        memory_type: m.memory_type ?? "semantic",
        tags: Array.isArray(m.tags) ? m.tags : [],
        health: m.health,
        created_at: Number(m.created_at) || 0,
        example: GRAPH_SEED_TEXTS.has(m.content ?? ""),
        yours: m.provenance ? m.provenance.session_id === conversation : null,
      });
    }
    return out;
  };
  let nodes: GraphNode[] = [];
  // Whether the list is what the engine holds now. A failed read must never look
  // like an empty graph.
  let listed = false;
  try {
    nodes = await listNodes();
    if (nodes.length === 0 && (!text || !text.trim())) {
      const seeds = GRAPH_SEEDS;
      await mentedbToolCall(secrets, "store_memories", {
        agent_id: agentId,
        memories: seeds.map((mem) => ({
          content: mem.content,
          memory_type: mem.memory_type,
          tags: [...mem.tags, `project:${project}`],
        })),
      });
      nodes = await listNodes();
    }
    listed = true;
  } catch (err) {
    console.error("explore memory list failed:", err);
    if (!text?.trim()) {
      return respond(502, { error: "The shared graph could not be read. Please try again." });
    }
  }
  const nodeIds = new Set(nodes.map((n) => n.id));
  const byContent = new Map(nodes.map((n) => [n.content.trim(), n.id]));

  // 3. Resolve the ids of what this turn recalled, so the client can animate
  // exactly those nodes. Context items carry real memory ids and
  // relevance_score from the engine; content matching is only the fallback.
  // What the turn stores lands behind the answer, and the client polls for it.
  const recalledRaw = dedupeByContent(
    (Array.isArray(turn.context) ? turn.context : []) as Array<{
      id?: string;
      content: string;
      memory_type?: string;
    }>
  );
  const recalled = recalledRaw.map((m) => ({
    content: m.content,
    memory_type: typeName(m.memory_type ?? "semantic"),
    id: m.id ?? byContent.get((m.content ?? "").trim()) ?? null,
  }));
  // Recall reaches shared/global memories that live outside this space's
  // listing; add them as real nodes so the graph can highlight what the
  // engine actually recalled instead of silently dropping it. Past messages
  // stay out: they are what was said, not facts.
  for (const r of recalled) {
    if (r.id && r.memory_type !== "episodic" && !nodeIds.has(r.id)) {
      nodeIds.add(r.id);
      nodes.push({
        id: r.id,
        content: r.content,
        memory_type: r.memory_type,
        tags: [],
        created_at: 0,
        example: false,
        yours: false,
      });
    }
  }

  // 4. The relations the engine recorded between these memories, with its own
  // types and scores. Nothing is added from the wording.
  const relations = relationsOf(nodes, secrets);

  // 5. A short answer from the recalled memories alone. The model also names the
  // ones it used, so the page can show them. No answer when the model is down.
  let response: string | null = null;
  let used: number[] | null = null;
  if (text && text.trim()) {
    try {
      const said = await exploreAnswer(
        text.trim(),
        recalled.map((r) => ({ content: r.content, by: whoSaid(nodes.find((n) => n.id === r.id)) }))
      );
      response = said.answer;
      used = said.used;
    } catch (err) {
      console.error("explore reply generation failed:", err);
    }
  }

  return respond(200, {
    recalled: recalled.map((r, i) => ({ ...r, used: used?.includes(i) ?? null })),
    response,
    nodes,
    edges: await relations,
    listed,
  });
}

// ---------------------------------------------------------------------------
// Seed persona memories
// ---------------------------------------------------------------------------

const PERSONAS: Record<string, Array<{ content: string; memory_type: string; tags: string[] }>> = {
  developer: [
    {
      content: "The user uses MongoDB and Express.js for backend projects",
      memory_type: "semantic",
      tags: ["preference", "tech-stack"],
    },
    {
      content: "The user prefers TypeScript over JavaScript for all new projects",
      memory_type: "semantic",
      tags: ["preference", "language"],
    },
    {
      content:
        "The user built an online shop with product listings, a cart and Stripe checkout last year",
      memory_type: "semantic",
      tags: ["project", "e-commerce"],
    },
    {
      content: "The user works in VS Code with vim keybindings and the GitHub Dark theme",
      memory_type: "semantic",
      tags: ["preference", "editor"],
    },
    {
      content: "The user deploys to AWS with Docker containers on ECS Fargate",
      memory_type: "procedural",
      tags: ["deployment", "aws"],
    },
    {
      content:
        "Firebase went badly for the user: the billing was unpredictable and queries were limited",
      memory_type: "anti_pattern",
      tags: ["pain", "firebase"],
    },
  ],
  student: [
    {
      content:
        "The user is a computer science student who studies machine learning and neural networks",
      memory_type: "semantic",
      tags: ["education", "ml"],
    },
    {
      content: "The user uses Python and Jupyter notebooks for all coursework",
      memory_type: "semantic",
      tags: ["preference", "tools"],
    },
    {
      content: "The user's thesis is about transformer attention mechanisms",
      memory_type: "semantic",
      tags: ["project", "research"],
    },
    {
      content:
        "The user prefers PyTorch over TensorFlow because debugging is much easier",
      memory_type: "semantic",
      tags: ["preference", "framework"],
    },
    {
      content: "The user works on a MacBook Pro in VS Code",
      memory_type: "semantic",
      tags: ["preference", "hardware"],
    },
    {
      content:
        "Google Colab went badly for the user: it kept disconnecting during long training runs",
      memory_type: "anti_pattern",
      tags: ["pain", "colab"],
    },
  ],
  pm: [
    {
      content: "The user manages a B2B product for HR analytics",
      memory_type: "semantic",
      tags: ["project", "product"],
    },
    {
      content:
        "The user's team works in sprints of two weeks and tracks them in Jira",
      memory_type: "procedural",
      tags: ["process", "agile"],
    },
    {
      content:
        "The user's product has a React frontend, a Node.js backend and a PostgreSQL database",
      memory_type: "semantic",
      tags: ["tech-stack"],
    },
    {
      content:
        "The user's product targets companies with 500 or more employees",
      memory_type: "semantic",
      tags: ["business", "target-market"],
    },
    {
      content: "The user draws wireframes in Figma and uses Amplitude for analytics",
      memory_type: "semantic",
      tags: ["tools"],
    },
    {
      content:
        "The user's team tried Mixpanel, found its pricing confusing and switched to Amplitude",
      memory_type: "anti_pattern",
      tags: ["pain", "analytics"],
    },
  ],
};

async function handleSeed(
  body: SeedRequest,
  secrets: Secrets
): Promise<LambdaResponse> {
  const { session_id, persona } = body;

  if (!session_id || !persona) {
    return respond(400, { error: "Missing session_id or persona" });
  }

  const memories = PERSONAS[persona];
  if (!memories) {
    return respond(400, {
      error: `Invalid persona: ${persona}. Must be one of: developer, student, pm`,
    });
  }

  const project = `demo-${session_id}`;

  // One batched call: the per user write lock serialized individual stores
  // server side, so eight parallel store_memory calls took about 18 seconds.
  let seeded = 0;
  try {
    const result = (await mentedbToolCall(secrets, "store_memories", {
      agent_id: agentIdFor(session_id),
      memories: memories.map((mem) => ({
        content: mem.content,
        memory_type: mem.memory_type,
        tags: [...mem.tags, `project:${project}`],
      })),
    })) as { stored?: number };
    seeded = result.stored ?? memories.length;
  } catch (err) {
    console.error("Batch seed failed:", err);
    return respond(502, { error: "The example memories could not be loaded. Please try again." });
  }

  return respond(200, { ok: true, seeded, memories: memories.map((m, i) => ({
    id: `seed-${i}`,
    content: m.content,
    memory_type: m.memory_type,
    tags: m.tags,
    health: 1.0,
  }))});
}

// ---------------------------------------------------------------------------
// Two people, one agent: both talk to the agent of their browser session, each
// under a user id of their own. The model gets one message and the memories the
// engine returned for it, never a chat history, so the answer can only know
// what those memories say.
// ---------------------------------------------------------------------------

const SHARED_FACT = "The team dinner is on Thursday at 7 pm at Lupo.";

async function handlePeopleAsk(
  req: PeopleAskRequest,
  secrets: Secrets
): Promise<LambdaResponse> {
  const { session_id: sessionId, person } = req;
  const message = typeof req.message === "string" ? req.message.trim() : "";
  if (!validSession(sessionId)) return respond(400, { error: "Missing or invalid session_id" });
  if (!isPerson(person)) return respond(400, { error: "Unknown person" });
  if (message.length < 2 || message.length > 400) {
    return respond(400, { error: "A message of 2 to 400 characters is required" });
  }

  const agentId = agentIdFor(sessionId);
  const userId = userIdFor(sessionId, person);
  let turn: { context?: MemoryContext[] };
  try {
    turn = (await mentedbToolCall(secrets, "process_turn", {
      user_message: message,
      assistant_response: "",
      turn_id: 1,
      project_context: `demo-${sessionId}`,
      agent_id: agentId,
      user_id: userId,
      session_id: `demo-${sessionId}-${person}`,
    })) as typeof turn;
  } catch (err) {
    console.error("people process_turn failed:", err);
    return respond(502, { error: "The memory service did not answer. Please try again." });
  }
  const received = Array.isArray(turn.context) ? turn.context : [];

  const system = [
    `You are an assistant that several people talk to. Right now you are talking to ${PEOPLE[person]}.`,
    "Answer in one or two short sentences, in plain text.",
    `If ${PEOPLE[person]} tells you something, confirm that one thing.`,
    "If you are asked something, answer only from the memories below. If they do not hold the",
    "answer, say that you do not know. Never guess, and never tell what to do about it.",
    "Each memory has the time it was learned. If two disagree, the later one holds.",
    `"The user" in a memory is ${PEOPLE[person]}.`,
    "",
    "Memories:",
    memoryLines(received),
  ].join("\n");

  // Whose memory each one is comes from the account's own list, not from the
  // fact that it was returned.
  const [{ text: answer }, listed] = await Promise.all([
    callBedrock(system, [{ role: "user", content: message }]),
    received.length
      ? (mentedbRestGet(secrets, `/api/memories?agent_id=${agentId}&limit=100`) as Promise<{
          memories?: ListedMemory[];
        }>).catch(() => ({ memories: [] as ListedMemory[] }))
      : { memories: [] as ListedMemory[] },
  ]);
  const ownerOf = new Map((listed.memories ?? []).map((m) => [m.memory_id, m.user_id ?? ""]));
  const people = new Map(
    (Object.keys(PEOPLE) as Person[]).map((p) => [userIdFor(sessionId, p), p as string])
  );

  return respond(200, {
    response: answer,
    model: BEDROCK_MODEL_DISPLAY,
    memories: received.map((m) => {
      const owner = m.id ? ownerOf.get(m.id) : undefined;
      return {
        id: m.id ?? null,
        content: m.content ?? "",
        type: typeName(m.memory_type),
        reason: m.reason ?? null,
        owner: owner === undefined ? null : (people.get(owner) ?? "shared"),
      };
    }),
  });
}

// The agent of this browser session owns the fact and no user does, so both
// people get it and no other visitor does.
async function handlePeopleShare(
  req: { session_id?: unknown },
  secrets: Secrets
): Promise<LambdaResponse> {
  const { session_id: sessionId } = req;
  if (!validSession(sessionId)) return respond(400, { error: "Missing or invalid session_id" });
  try {
    await mentedbToolCall(secrets, "store_memories", {
      agent_id: agentIdFor(sessionId),
      memories: [
        {
          content: SHARED_FACT,
          memory_type: "semantic",
          tags: ["team", `project:demo-${sessionId}`],
        },
      ],
    });
  } catch (err) {
    console.error("people store_memories failed:", err);
    return respond(502, { error: "The shared fact could not be saved. Please try again." });
  }
  return respond(200, { content: SHARED_FACT });
}

// ---------------------------------------------------------------------------
// Main Lambda handler
// ---------------------------------------------------------------------------

// Demo memories are ephemeral showcase data. Anything older than the retention
// window is trimmed on a schedule so the account can never accumulate into a
// recall flood (the pinned/nil-owned pile that made the demo show 40+ duplicate
// ALWAYS memories). Longer than any real session, so active visitors are never
// disrupted.
const RETENTION_HOURS = 3;
const CLEANUP_MAX_PER_RUN = 3000;

interface StoredMemory {
  id: string;
  created_at: string | number;
  agent_id: string;
}

// Every memory of the account, whoever it belongs to. The export also holds the
// raw turns and example requests, which the memory list leaves out. If it does
// not answer, the list still covers the facts.
async function* accountMemories(secrets: Secrets): AsyncGenerator<StoredMemory> {
  const exported = async (after: string) =>
    (await mentedbRestGet(
      secrets,
      `/api/memories/export?limit=1000${after ? `&after=${encodeURIComponent(after)}` : ""}`
    )) as { memories?: StoredMemory[]; next?: string | null };
  let page = await exported("").catch((err) => {
    console.error("export failed, falling back to the memory list:", err);
    return null;
  });
  if (page) {
    for (let i = 0; i < 80 && page; i++) {
      yield* page.memories ?? [];
      page = page.next ? await exported(page.next) : null;
    }
    return;
  }
  let cursor = "";
  for (let i = 0; i < 80; i++) {
    const data = (await mentedbRestGet(
      secrets,
      `/api/memories?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`
    )) as { memories?: ListedMemory[]; next_cursor?: string | null };
    for (const m of data.memories ?? []) {
      yield { id: m.memory_id ?? "", created_at: m.created_at ?? "", agent_id: m.agent_id ?? "" };
    }
    cursor = data.next_cursor ?? "";
    if (!cursor) return;
  }
}

async function runDemoCleanup(secrets: Secrets): Promise<number> {
  const cutoffMicros = (Date.now() - RETENTION_HOURS * 3600 * 1000) * 1000;
  // The preset agent files and the long conversation are permanent fixtures of
  // the demo, not visitor debris; retention must never sweep them (it did once,
  // which left the agent files demo answering with zero receipts).
  const toDelete: string[] = [];
  try {
    for await (const m of accountMemories(secrets)) {
      if (!m.id || typeof m.agent_id !== "string" || isSharedAgent(m.agent_id)) continue;
      const createdAt = Number(m.created_at);
      if (createdAt > 0 && createdAt < cutoffMicros) toDelete.push(m.id);
      if (toDelete.length >= CLEANUP_MAX_PER_RUN) break;
    }
  } catch (err) {
    console.error("reading the memories stopped early:", err);
  }
  let deleted = 0;
  const concurrency = 10;
  for (let i = 0; i < toDelete.length; i += concurrency) {
    const batch = toDelete.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (id) => {
        try {
          await mentedbToolCall(secrets, "forget_memory", {
            id,
            reason: "demo retention cleanup",
          });
          deleted++;
        } catch {
          // best effort; the next scheduled run retries the rest
        }
      })
    );
  }
  return deleted;
}

// ---------------------------------------------------------------------------
// Agent file demo: ingest a real instruction file once, then ask for tasks
// and watch the handful of governing rules arrive instead of the whole file.
// ---------------------------------------------------------------------------

const AGENT_FILE_SOURCE_TAG = "source:agent-file-demo";
const AGENT_FILE_MIN = 200;
const AGENT_FILE_MAX = 200_000;

function jsonResult(statusCode: number, body: unknown): LambdaResponse {
  return { statusCode, headers: {}, body: JSON.stringify(body) };
}

async function handleAgentFileIngest(
  req: { session_id?: unknown; content?: unknown },
  secrets: Secrets,
  ip: string
): Promise<LambdaResponse> {
  const sessionId = typeof req.session_id === "string" ? req.session_id : "";
  const content = typeof req.content === "string" ? req.content : "";
  if (!sessionId || content.trim().length < AGENT_FILE_MIN) {
    return jsonResult(400, {
      error: "session_id and an agent file of at least 200 characters are required",
    });
  }
  if (content.length > AGENT_FILE_MAX) {
    return jsonResult(400, { error: "File too large for the demo, the limit is 200 KB." });
  }
  // Parsing a pasted file runs an LLM over the whole thing, so it gets a
  // much tighter budget than chat requests.
  if (!(await checkRateLimit(ip, "af-ingest", 4))) {
    return jsonResult(429, {
      error: "Ingest limit reached for this hour. Try one of the preset files.",
    });
  }
  const result = (await mentedbToolCall(secrets, "ingest_agent_file", {
    content,
    async: true,
    agent_id: agentIdFor(`af:${sessionId}`),
    source_tag: AGENT_FILE_SOURCE_TAG,
  })) as { job_id?: string };
  if (!result?.job_id) {
    throw new Error("ingest_agent_file did not return a job id");
  }
  return jsonResult(200, {
    job_id: result.job_id,
    file_tokens: Math.ceil(content.length / 4),
  });
}

async function handleAgentFileStatus(
  params: Record<string, string | undefined>,
  secrets: Secrets
): Promise<LambdaResponse> {
  const jobId = params["job_id"] ?? "";
  if (!/^[0-9a-fA-F-]{16,64}$/.test(jobId)) {
    return jsonResult(400, { error: "job_id is required" });
  }
  const status = await mentedbToolCall(secrets, "get_ingest_status", { job_id: jobId });
  return jsonResult(200, status ?? { status: "unknown" });
}

// Every question is answered twice by the same model with the same instructions
// and task: once with the whole file, once with only the rules memory delivers.
const AGENT_FILE_ASKS_PER_HOUR = 30;
// The function has 60 seconds; one slow side must not take the other with it.
const AGENT_FILE_SIDE_MS = 50_000;

interface AgentFileRule {
  content: string;
  type: string;
  reason: string;
}

async function agentFileRules(agentId: string, task: string, secrets: Secrets): Promise<AgentFileRule[]> {
  const ctx = (await mentedbToolCall(secrets, "get_injection_context", {
    query: task,
    agent_id: agentId,
    max_items: 8,
  })) as { memories?: Array<Record<string, unknown>> };
  // Only the rules that came from the ingested file; the demo account's
  // unrelated shared memories never show up here. Two stored copies of a rule
  // are one rule.
  return dedupeByContent(
    (ctx.memories ?? [])
      .filter((m) => Array.isArray(m.tags) && (m.tags as string[]).includes(AGENT_FILE_SOURCE_TAG))
      .map((m) => ({
        content: String(m.content ?? ""),
        type: String(m.memory_type ?? m.type ?? "semantic"),
        reason: String(m.reason ?? "relevant"),
      }))
  );
}

async function agentFileAnswer(repository: string, rules: string, task: string) {
  const started = Date.now();
  const reply = await callBedrock(agentFilePrompt(repository, rules), [{ role: "user", content: task }]);
  return {
    answer: reply.text,
    input_tokens: reply.inputTokens,
    output_tokens: reply.outputTokens,
    cost_usd:
      (reply.inputTokens * PRICE_PER_MILLION.input + reply.outputTokens * PRICE_PER_MILLION.output) / 1e6,
    model_seconds: (Date.now() - started) / 1000,
  };
}

/** One side's result, or a plain word that it failed. The log gets the kind of
 *  the error only: the text of a pasted file must never end up there. */
async function agentFileSide<T>(name: string, work: Promise<T>): Promise<T | { error: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), AGENT_FILE_SIDE_MS);
      }),
    ]);
  } catch (err) {
    console.error(`agent file answer failed (${name}):`, err instanceof Error ? err.name : "unknown");
    return { error: "This answer did not come through. Please try again." };
  } finally {
    clearTimeout(timer);
  }
}

async function handleAgentFileAsk(
  req: { session_id?: unknown; prompt?: unknown; preset?: unknown; file?: unknown },
  secrets: Secrets,
  ip: string
): Promise<LambdaResponse> {
  const sessionId = typeof req.session_id === "string" ? req.session_id : "";
  const task = typeof req.prompt === "string" ? req.prompt.trim() : "";
  if (!sessionId || task.length < 4 || task.length > 600) {
    return jsonResult(400, { error: "session_id and a prompt of 4 to 600 characters are required" });
  }
  const presetKey = typeof req.preset === "string" ? req.preset : "";
  const preset = Object.hasOwn(AGENT_FILE_PRESETS, presetKey) ? AGENT_FILE_PRESETS[presetKey] : undefined;
  // A pasted file is not kept here. The page sends it again with each question.
  const file = preset ? preset.text : typeof req.file === "string" ? req.file : "";
  if (file.trim().length < AGENT_FILE_MIN || file.length > AGENT_FILE_MAX) {
    return jsonResult(400, { error: "Pick one of the files, or paste your own of 200 characters to 200 KB." });
  }
  if (!(await checkRateLimit(ip, "af-ask", AGENT_FILE_ASKS_PER_HOUR))) {
    return jsonResult(429, {
      error: `You have reached the limit of ${AGENT_FILE_ASKS_PER_HOUR} comparisons an hour. Please try again later.`,
    });
  }
  const agentId = agentIdFor(preset ? preset.agent_key : `af:${sessionId}`);
  const repository = preset?.repository ?? "";

  let rules: AgentFileRule[] | null = null;
  const withMemory = async () => {
    const started = Date.now();
    const found = await agentFileRules(agentId, task, secrets);
    const memorySeconds = (Date.now() - started) / 1000;
    rules = found;
    const list = found.map((r) => `- ${r.content}`).join("\n") || "(none)";
    return { ...(await agentFileAnswer(repository, list, task)), memory_seconds: memorySeconds };
  };
  const [whole, memory] = await Promise.all([
    agentFileSide("whole file", agentFileAnswer(repository, file, task)),
    agentFileSide("memory", withMemory()),
  ]);

  return jsonResult(200, {
    model: BEDROCK_MODEL_DISPLAY,
    price_per_million: PRICE_PER_MILLION,
    rules,
    whole,
    memory,
  });
}

// A model reads both answers and says which one is better for this repository. It
// does not know which is which. This is a request of its own, so the answers are
// on the page before it starts and stay there if it fails. The answers come back
// from the browser and are used for nothing but this.
const AGENT_FILE_ANSWER_MAX = 8000;

async function handleAgentFileJudge(
  req: { prompt?: unknown; preset?: unknown; file?: unknown; answers?: unknown; first?: unknown },
  ip: string
): Promise<LambdaResponse> {
  const task = typeof req.prompt === "string" ? req.prompt.trim() : "";
  const presetKey = typeof req.preset === "string" ? req.preset : "";
  const preset = Object.hasOwn(AGENT_FILE_PRESETS, presetKey) ? AGENT_FILE_PRESETS[presetKey] : undefined;
  const file = preset ? preset.text : typeof req.file === "string" ? req.file : "";
  const { whole, memory } = (req.answers ?? {}) as Record<string, unknown>;
  const usable = (a: unknown): a is string =>
    typeof a === "string" && a.trim().length > 0 && a.length <= AGENT_FILE_ANSWER_MAX;
  if (task.length < 4 || task.length > 600 || file.trim().length < AGENT_FILE_MIN || file.length > AGENT_FILE_MAX) {
    return jsonResult(400, { error: "A file and a task of 4 to 600 characters are required." });
  }
  if (!usable(whole) || !usable(memory)) {
    return jsonResult(400, { error: `Two answers of at most ${AGENT_FILE_ANSWER_MAX} characters are required.` });
  }
  if (!(await checkRateLimit(ip, "af-judge", AGENT_FILE_ASKS_PER_HOUR))) {
    return jsonResult(429, { error: "The limit of verdicts for this hour is reached. The two answers above still stand." });
  }
  // The order can be given, so a test can ask for both.
  const first = req.first === "whole" || req.first === "memory" ? req.first : Math.random() < 0.5 ? "whole" : "memory";
  const verdict = await agentFileSide(
    "judge",
    judgeAnswers({ repository: preset?.repository ?? "", file, task, answers: { whole, memory }, first })
  );
  return "error" in verdict
    ? jsonResult(502, { error: "The comparison by a model did not come through. Both answers still stand." })
    : jsonResult(200, verdict);
}

// ---------------------------------------------------------------------------
// Long conversation demo: one question, answered from the whole conversation and
// from the memories of it. The conversation is held here, a request brings only
// the question and the visitor's own last few.
// ---------------------------------------------------------------------------

// A question sends some 30,000 tokens to the model, so it gets a budget of its
// own: per visitor, and for all of them together.
const LONG_QUESTIONS_PER_HOUR = 20;
const LONG_QUESTIONS_PER_HOUR_ALL = 600;

async function handleLongAsk(
  body: Record<string, unknown>,
  secrets: Secrets,
  ip: string
): Promise<LambdaResponse> {
  const question = readLongQuestion(body, validSession);
  if (typeof question === "string") return respond(400, { error: question });
  if (!(await checkRateLimit(ip, "long", LONG_QUESTIONS_PER_HOUR))) {
    return respond(429, {
      error: `This demo answers ${LONG_QUESTIONS_PER_HOUR} questions per hour for each visitor, because each one sends the whole conversation to the model. Please come back in an hour.`,
    });
  }
  if (!(await checkRateLimit("all", "long", LONG_QUESTIONS_PER_HOUR_ALL))) {
    return respond(429, {
      error: "Many people are using this demo right now and its hourly limit is reached. Please try again later.",
    });
  }
  return respond(200, await answerLongQuestion(secrets, question));
}

export const handler = async (
  event: LambdaFunctionUrlEvent
): Promise<LambdaResponse> => {
  // Scheduled EventBridge trigger: run retention cleanup, not an HTTP request.
  if ((event as unknown as { source?: string }).source === "aws.events") {
    try {
      const secrets = await getSecrets();
      const deleted = await runDemoCleanup(secrets);
      console.log(`demo cleanup: forgot ${deleted} memories past retention`);
    } catch (err) {
      console.error("demo cleanup failed:", err);
    }
    return { statusCode: 200, headers: {}, body: "cleanup complete" };
  }

  const method = event.requestContext.http.method;
  const path = event.requestContext.http.path;
  const origin = event.headers?.["origin"] ?? event.headers?.["Origin"];

  // Handle CORS preflight
  if (method === "OPTIONS") {
    return { statusCode: 204, headers: corsHeaders(origin), body: "" };
  }

  // Validate origin
  if (ALLOWED_ORIGIN !== "*" && origin) {
    const allowed = ALLOWED_ORIGIN.split(",");
    if (!allowed.includes(origin)) {
      return respond(403, { error: "Origin not allowed" }, origin);
    }
  }

  // Rate limiting
  const clientIp =
    event.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() ??
    event.requestContext.http.sourceIp;

  const withinLimit = await checkRateLimit(clientIp);
  if (!withinLimit) {
    return respond(
      429,
      { error: "You have reached the limit of this demo for now. Please try again in an hour." },
      origin
    );
  }

  // Load secrets
  let secrets: Secrets;
  try {
    secrets = await getSecrets();
  } catch (err) {
    console.error("Failed to load secrets:", err);
    return respond(500, { error: "Internal configuration error" }, origin);
  }

  // Parse body for POST requests
  let body: Record<string, unknown> = {};
  if (method === "POST" && event.body) {
    try {
      const raw = event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf-8")
        : event.body;
      body = JSON.parse(raw);
    } catch {
      return respond(400, { error: "Invalid JSON body" }, origin);
    }
  }

  // Router
  try {
    if (method === "POST" && path === "/api/chat") {
      const result = await handleChat(body as unknown as ChatRequest, secrets);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/reset") {
      const result = await handleReset(body as unknown as ResetRequest, secrets);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "GET" && path === "/api/memories") {
      const result = await handleMemories(event.queryStringParameters ?? {}, secrets);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/seed") {
      const result = await handleSeed(body as unknown as SeedRequest, secrets);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/explore") {
      const result = await handleExplore(
        body as { session_id?: string; text?: string; turn_id?: number; conversation_id?: string },
        secrets
      );
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/people/ask") {
      const result = await handlePeopleAsk(body, secrets);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/people/share") {
      const result = await handlePeopleShare(body, secrets);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/agent-file/ingest") {
      const result = await handleAgentFileIngest(body, secrets, clientIp);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "GET" && path === "/api/agent-file/status") {
      const result = await handleAgentFileStatus(event.queryStringParameters ?? {}, secrets);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/agent-file/ask") {
      const result = await handleAgentFileAsk(body, secrets, clientIp);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/agent-file/judge") {
      const result = await handleAgentFileJudge(body, clientIp);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "POST" && path === "/api/long/ask") {
      const result = await handleLongAsk(body, secrets, clientIp);
      return { ...result, headers: { ...result.headers, ...corsHeaders(origin) } };
    }

    if (method === "GET" && path === "/api/long/record") {
      return respond(200, { record: await publicRecord() }, origin);
    }

    // Health check
    if (method === "GET" && (path === "/" || path === "/api/health")) {
      return respond(200, { status: "ok", version: "1.0.0" }, origin);
    }

    return respond(404, { error: `Not found: ${method} ${path}` }, origin);
  } catch (err) {
    console.error("Unhandled error:", err);
    return respond(500, { error: "Something went wrong. Please try again." }, origin);
  }
};
