import { callBedrock } from "./bedrock";
import { CHAT_STYLE } from "./chatPrompt";

/** The answer of the shared graph: from the recalled facts, and with the ones it used. */
export interface ExploreAnswer {
  answer: string;
  /** Places in the list of facts, null when the model did not say. */
  used: number[] | null;
  /** The message only asked, and told nothing. */
  question: boolean;
}

export interface ToldFact {
  content: string;
  by: Teller;
}

/** Who said a fact: this visitor, another one, or nobody but us, as an example. */
export type Teller = "visitor" | "other" | "example" | "unknown";

/** What another visitor said is shown on the page and never answers this one: the
 *  model takes "the user" in it for the visitor who asks. */
type Counted = Exclude<Teller, "other">;

const SAID_BY: Record<Counted, string> = {
  visitor: "this visitor",
  example: "example",
  unknown: "unknown",
};

const LONGEST = 400;

/** Room for the whole reply. Every fact is written back in it, so a long one is
 *  named by its beginning: one long memory must not cut off everyone's answers. */
const REPLY_TOKENS = 1600;
const nameOf = (f: ToldFact) => (f.content.length > 200 ? `${f.content.slice(0, 200)}...` : f.content);

const counted = (facts: ToldFact[]) => facts.filter((f): f is ToldFact & { by: Counted } => f.by !== "other");

export function explorePrompt(facts: ToldFact[]): string {
  const list = counted(facts);
  return [
    "You are a memory that many visitors share. A visitor writes one message, and you speak to this visitor. Fill in the JSON object at the end and write nothing else.",
    "",
    '"kind": one word for what the message does. "news" when it tells you something, "question" when it wants something answered or told, "both" when it does both.',
    '"about": the person, thing or matter the message is about, in a few words.',
    '"facts": the whole list, already written for you. Copy it and fill in two things for every fact, each judged by itself. "says": what the fact says about what you wrote in "about", in a few words, or "nothing". A part of the fact is enough, even if the rest is about something else or another fact already answers. "fits": "yes" when it says something about it, "no" when it is about something else.',
    '"news": for "news" and "both". One short sentence to the visitor with what you know now. It is you who speaks, so turn the message around: what the visitor says with I, my, we and our becomes you and your. "I sold my boat" becomes "You sold your boat." Keep every name, number and date. When a fact below said otherwise about the same thing, add what it was before. Empty for "question".',
    '"answer": for "question" and "both". One to three short sentences, from the facts that fit and nothing else, with their exact names, numbers and dates. Say nothing about the facts that do not fit. When the message asks for one thing, answer that. When it asks about a person or thing as a whole, say what every fact that fits says. When no fact answers it, write to the visitor that they have not told you that yet. Never guess. Empty for "news".',
    "",
    'Only "the user" in a fact said by this visitor means this visitor, and you write you for it. Whoever has a name in a fact is somebody else, also when this visitor said it: keep the name. Examples are about the team of this demo, and they answer any question they fit.',
    "Plain words, no markdown.",
    "",
    ...(list.length ? ["Who said the facts:", ...list.map((f) => `- ${f.content} (${SAID_BY[f.by]})`)] : ["There are no facts."]),
    "",
    "The JSON object to fill in:",
    `{"kind":"","about":"","facts":{${list.map((f) => `${JSON.stringify(nameOf(f))}:{"says":"","fits":""}`).join(",")}},"news":"","answer":""}`,
  ].join("\n");
}

/** The same words, whatever the marks and spaces around them. */
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Reads each field by itself, so one stray mark in the reply does not lose the
 *  rest. Null when there is nothing in it that can be shown. */
export function readExploreAnswer(text: string, facts: ToldFact[]): (ExploreAnswer & { asked: boolean }) | null {
  const field = (name: string): string => {
    const quoted = text.match(new RegExp(`"${name}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`))?.[1];
    if (!quoted) return "";
    try {
      return (JSON.parse(quoted.replace(/[\r\n\t]+/g, " ")) as string).trim();
    } catch {
      return "";
    }
  };
  const [news, answer] = [field("news"), field("answer")];
  // The model says what the message was, and only that part is shown.
  const parts = { news: [news || answer], question: [answer || news], both: [news, answer] };
  const does = field("kind");
  const reply = (does in parts ? parts[does as keyof typeof parts] : [answer || news]).filter(Boolean).join(" ");
  if (!reply) {
    // Plain words are an answer too. Anything that looks like a broken object is not.
    const plain = text.trim();
    return plain && !/[{}[\]"]/.test(plain) ? { answer: plain.slice(0, LONGEST), used: null, asked: true, question: false } : null;
  }
  // Behind every fact stands whether it fits.
  const verdicts = [...text.matchAll(/"((?:[^"\\]|\\.)+)"\s*:\s*\{([^{}]*)\}/g)];
  const goneBy = new Set(verdicts.filter((v) => /"fits"\s*:\s*"?yes/i.test(v[2])).map((v) => letters(v[1])));
  const used = verdicts.length
    ? facts.flatMap((f, i) => (f.by !== "other" && goneBy.has(letters(nameOf(f))) ? [i] : []))
    : null;
  return { answer: reply.slice(0, LONGEST), used, asked: does !== "news", question: does === "question" };
}

/** The facts the finished answer takes something from. While it writes, the model
 *  often answers from a fact it has just called unfit, so it is asked afterwards. */
async function takenFrom(message: string, answer: string, facts: ToldFact[]): Promise<number[]> {
  const list = facts.flatMap((f, i) => (f.by === "other" ? [] : [{ i, name: nameOf(f) }]));
  if (!list.length) return [];
  const content = [
    "Somebody asked a question and got an answer that was written from a list of facts.",
    "",
    `Question: ${message}`,
    `Answer: ${answer}`,
    "",
    "Facts:",
    ...list.map((f, n) => `${n + 1}. ${f.name}`),
    "",
    "From which facts does the answer take what it says? Reply with their numbers only, separated by commas. When it takes nothing from any of them, reply 0.",
  ].join("\n");
  const { text } = await callBedrock(CHAT_STYLE, [{ role: "user", content }], 60);
  return [...text.matchAll(/\d+/g)].flatMap((n) => list[Number(n[0]) - 1]?.i ?? []);
}

export async function exploreAnswer(message: string, facts: ToldFact[]): Promise<ExploreAnswer> {
  // Told in the message itself, the model speaks to the visitor. As a system prompt
  // it often hands the visitor's own sentence back.
  const content = `${explorePrompt(facts)}\n\nThe message of the visitor:\n${message}`;
  let first: ExploreAnswer | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { text } = await callBedrock(CHAT_STYLE, [{ role: "user", content }], REPLY_TOKENS);
    const read = readExploreAnswer(text, facts);
    if (!read) continue;
    const { answer, asked, question } = read;
    if (!asked) return { answer, used: read.used, question };
    // Without it the marks are less sure, and the answer is as good.
    const taken = await takenFrom(message, answer, facts).catch(() => []);
    const used = read.used || taken.length ? [...new Set([...(read.used ?? []), ...taken])].sort((a, b) => a - b) : null;
    // An answer from none of the facts is asked for once more: now and then the
    // model overlooks the one that fits.
    if (used?.length || !counted(facts).length) return { answer, used, question };
    first ??= { answer, used, question };
  }
  if (first) return first;
  throw new Error("the model gave no answer that can be shown");
}
