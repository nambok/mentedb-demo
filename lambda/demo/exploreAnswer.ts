import { callBedrock } from "./bedrock";
import { CHAT_STYLE } from "./chatPrompt";

/** The answer of the shared graph: from the recalled facts, and with the ones it used. */
export interface ExploreAnswer {
  answer: string;
  /** Places in the list of facts, null when the model did not say. */
  used: number[] | null;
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

const HEADINGS: Record<Counted, string> = {
  visitor: "Said by the visitor who writes now. The user in them is this visitor, so they answer what is asked about I and my:",
  example: "Examples about the team of this demo. They answer any question they fit:",
  unknown: "Nobody knows who said these. The user in them may be somebody else:",
};

const LONGEST = 400;

export function explorePrompt(facts: ToldFact[]): string {
  return [
    "You are a memory that many visitors share. A visitor writes one message, and you speak to this visitor. Fill in four fields, in this order. Always write the JSON object and nothing else.",
    "",
    '"kind": one word for what the message does. "news" when it tells you something, "question" when it wants something answered or told, "both" when it does both.',
    '"news": for "news" and "both". One short sentence to the visitor with what you know now. It is you who speaks, so turn the message around: what the visitor says with I, my, we and our becomes you and your. "I sold my boat" becomes "You sold your boat." Keep every name, number and date. When a fact below said otherwise about the same thing, add what it was before. Empty for "question".',
    '"answer": for "question" and "both". At most two short sentences, from the facts below and nothing else, with their exact names, numbers and dates. When several facts answer it, name them all. When none answers it, say that this visitor has not told you that yet. Never guess, and never mention fact numbers. Empty for "news".',
    '"used": the numbers of the facts you needed for it, and no others.',
    "",
    "Plain words, no markdown.",
    "",
    '{"kind":"","news":"","answer":"","used":[]}',
    "",
    ...(Object.keys(HEADINGS) as Counted[]).flatMap((by) => {
      const lines = facts.flatMap((f, i) => (f.by === by ? [`${i + 1}. ${f.content}`] : []));
      return lines.length ? [HEADINGS[by], ...lines, ""] : [];
    }),
    facts.some((f) => f.by !== "other") ? "" : "There are no facts.",
  ].join("\n");
}

/** Reads each field by itself, so one stray mark in the reply does not lose the
 *  rest. Null when there is nothing in it that can be shown. */
export function readExploreAnswer(text: string, facts: number): ExploreAnswer | null {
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
    return plain && !/[{}[\]"]/.test(plain) ? { answer: plain.slice(0, LONGEST), used: null } : null;
  }
  const list = text.match(/"used"\s*:\s*\[([\d\s,"]*)/)?.[1];
  const used =
    list === undefined
      ? null
      : [...new Set([...list.matchAll(/\d+/g)].map((n) => Number(n[0]) - 1))].filter((i) => i >= 0 && i < facts);
  return { answer: reply.slice(0, LONGEST), used };
}

export async function exploreAnswer(message: string, facts: ToldFact[]): Promise<ExploreAnswer> {
  // Told in the message itself, the model speaks to the visitor. As a system prompt
  // it often hands the visitor's own sentence back.
  const content = `${explorePrompt(facts)}\n\nThe message of the visitor:\n${message}`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { text } = await callBedrock(CHAT_STYLE, [{ role: "user", content }], 300);
    const read = readExploreAnswer(text, facts.length);
    if (read) return read;
  }
  throw new Error("the model gave no answer that can be shown");
}
