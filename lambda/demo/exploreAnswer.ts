import { callBedrock } from "./bedrock";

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

const HEADINGS: Record<Teller, string> = {
  visitor: "What this visitor said. The user is this visitor:",
  example: "Example facts about the team of this demo:",
  unknown: "Not known who said it:",
  other: "What other visitors said:",
};

/** The engine writes "the user" for whoever spoke. What another visitor said about
 *  themself never answers this one, or their home becomes the home of who asks. */
const isAboutSomebodyElse = (fact: ToldFact) => fact.by === "other" && /\bthe user\b/i.test(fact.content);

const LONGEST = 400;

export function explorePrompt(facts: ToldFact[]): string {
  return [
    "You are a memory that many visitors share. A visitor writes one message. Fill in four fields, in this order. Always write the JSON object and nothing else.",
    "",
    '"kind": one word for what the message does. "news" when it tells you something, "question" when it wants something answered or told, "both" when it does both.',
    '"news": for "news" and "both". One short sentence that takes in what the visitor said, and states it as something you know now and speaks to the visitor: their I is you, their my and our is your. Not "you said" or "you shared". Keep every name, number and date. When a fact below said otherwise about the same thing, add what it was before. It is new, so it need not be in the facts. Empty for "question".',
    '"answer": for "question" and "both". At most two short sentences, from the facts below and nothing else, with their exact names, numbers and dates. When several facts answer it, name them all. When none answers it, say that this memory does not hold it yet. Never guess, and never mention fact numbers. Empty for "news".',
    '"used": the numbers of the facts you needed for it, and no others.',
    "",
    "The visitor says I, my and our about themself. Example facts may answer any question they fit.",
    "Plain words, no markdown.",
    "",
    '{"kind":"","news":"","answer":"","used":[]}',
    "",
    ...(Object.keys(HEADINGS) as Teller[]).flatMap((by) => {
      const lines = facts.flatMap((f, i) => (f.by === by && !isAboutSomebodyElse(f) ? [`${i + 1}. ${f.content}`] : []));
      return lines.length ? [HEADINGS[by], ...lines, ""] : [];
    }),
    facts.every(isAboutSomebodyElse) ? "There are no facts." : "",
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
  const system = explorePrompt(facts);
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { text } = await callBedrock(system, [{ role: "user", content: message }], 300, attempt === 1 ? 0 : 0.5);
    const read = readExploreAnswer(text, facts.length);
    if (read) return read;
  }
  throw new Error("the model gave no answer that can be shown");
}
