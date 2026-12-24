import { callBedrock, BEDROCK_MODEL_DISPLAY, PRICE_PER_MILLION } from "./bedrock";

/** The two answers of the agent files demo: with the whole file, and with memory. */
export type JudgedSide = "whole" | "memory";

export interface JudgeInput {
  repository: string;
  file: string;
  task: string;
  answers: Record<JudgedSide, string>;
  /** Which answer the judge reads first. It is never told what this is about. */
  first: JudgedSide;
}

export interface JudgedRule {
  /** Word for word from the file. */
  rule: string;
  /** Null in `proof` when the answer has nothing on it. */
  whole: { followed: boolean; proof: string | null };
  memory: { followed: boolean; proof: string | null };
}

export interface Judgement {
  model: string;
  scores: Record<JudgedSide, number>;
  rules: JudgedRule[];
  /** Quoted rules that are not in the file, and so were left out. */
  dropped: number;
  difference: string;
  first: JudgedSide;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  seconds: number;
}

const MOST_RULES = 6;
const LONGEST_SENTENCE = 260;

const INSTRUCTIONS = [
  "You compare two answers that two coding agents gave to the same task in the same repository.",
  "You get the repository's rule file, the task, and the two answers, called Answer 1 and Answer 2.",
  "Their order is random and means nothing. Longer is not better.",
  "",
  "Work in this order:",
  `1. Find the rules in the file that this task calls for, at most ${MOST_RULES}: the commands, names, tools, formats and`,
  "   steps a careful reviewer of this repository would check in an answer to exactly this task.",
  "   Leave out every rule about something else. If no rule of the file bears on the task, the list is empty.",
  "2. Copy each rule word for word from the file. Never reword it, never join two rules, never invent one.",
  "3. For each rule look at each answer by itself. It is followed when the answer does what the rule asks or",
  "   names it. It is broken when the answer goes against it, or leaves out something the rule",
  "   requires for this task. Copy the few words of the answer that show it. If the answer has",
  "   nothing on it, the proof is an empty string.",
  "4. Give each answer a whole number from 0 to 10: does it do the task, is it right for this repository,",
  "   does it follow the rules above, and does it claim things nobody told it. An answer that breaks a rule",
  "   the other one follows cannot score higher because of its style. If neither is better, the numbers are equal.",
  "5. Write one plain sentence of at most 25 words that says what the difference is, using the words Answer 1 and Answer 2.",
  "",
  "Answer with JSON only, no other text:",
  '{"rules":[{"rule":"words from the file","answer_1":{"followed":true,"proof":"words from answer 1"},"answer_2":{"followed":false,"proof":""}}],"score_1":0,"score_2":0,"difference":"one sentence"}',
].join("\n");

export function judgePrompt(input: JudgeInput): { system: string; message: string } {
  const second: JudgedSide = input.first === "whole" ? "memory" : "whole";
  const part = (name: string, text: string) => `<${name}>\n${text}\n</${name}>`;
  return {
    system: INSTRUCTIONS,
    message: [
      input.repository,
      part("rule_file", input.file),
      part("task", input.task),
      part("answer_1", input.answers[input.first]),
      part("answer_2", input.answers[second]),
      "Compare the two answers now. JSON only.",
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

/** The same words count as the same, whatever the marks and line breaks around them. */
function words(text: string): string {
  return ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

/** Whether `quote` stands in `text`. A few letters could stand anywhere. */
function isQuoted(quote: string, text: string, least: number): boolean {
  const looked = words(quote);
  return looked.length - 2 >= least && words(text).includes(looked);
}

/** Reads what the judge wrote. Throws when it cannot be used. What it quotes is
 *  checked against the file and the answers, not taken on trust. */
export function readJudgement(
  text: string,
  input: JudgeInput
): Pick<Judgement, "scores" | "rules" | "dropped" | "difference"> {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to <= from) throw new Error("the judge gave no JSON");
  const said = JSON.parse(text.slice(from, to + 1)) as Record<string, unknown>;

  const score = (value: unknown): number => {
    const n = typeof value === "string" ? Number(value) : value;
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 10) throw new Error("a score is not 0 to 10");
    return Math.round(n);
  };
  const second: JudgedSide = input.first === "whole" ? "memory" : "whole";
  const scores = {
    [input.first]: score(said.score_1),
    [second]: score(said.score_2),
  } as Record<JudgedSide, number>;

  const about = (value: unknown, side: JudgedSide) => {
    const v = (value ?? {}) as { followed?: unknown; proof?: unknown };
    if (typeof v.followed !== "boolean") return null;
    const proof = typeof v.proof === "string" ? v.proof.trim() : "";
    return {
      followed: v.followed,
      proof: isQuoted(proof, input.answers[side], 2) ? proof.slice(0, 200) : null,
    };
  };
  const rules: JudgedRule[] = [];
  let dropped = 0;
  for (const r of Array.isArray(said.rules) ? (said.rules as Record<string, unknown>[]) : []) {
    const rule = typeof r?.rule === "string" ? r.rule.trim() : "";
    const [one, two] = [about(r?.answer_1, input.first), about(r?.answer_2, second)];
    const known = rules.some((k) => words(k.rule) === words(rule));
    if (!one || !two || known || !isQuoted(rule, input.file, 12)) {
      dropped++;
      continue;
    }
    // Said to be followed, but nothing in the answer shows it: no verdict to print.
    if ((one.followed && !one.proof) || (two.followed && !two.proof)) {
      dropped++;
      continue;
    }
    rules.push({ rule: rule.slice(0, 300), [input.first]: one, [second]: two } as unknown as JudgedRule);
  }

  const names: Record<JudgedSide, string> = {
    whole: "the answer with the whole file",
    memory: "the answer with MenteDB",
  };
  const sentence = typeof said.difference === "string" ? said.difference.trim() : "";
  if (!sentence) throw new Error("the judge said nothing about the difference");
  const named = sentence
    .replace(/\banswer 1\b/gi, names[input.first])
    .replace(/\banswer 2\b/gi, names[second])
    .replace(/(^|[.!?]\s+)the /g, "$1The ");
  return {
    scores,
    rules: rules.slice(0, MOST_RULES),
    dropped,
    difference: named.length > LONGEST_SENTENCE ? `${named.slice(0, LONGEST_SENTENCE - 1)}…` : named,
  };
}

export async function judgeAnswers(input: JudgeInput): Promise<Judgement> {
  const started = Date.now();
  const { system, message } = judgePrompt(input);
  let [inputTokens, outputTokens] = [0, 0];
  for (let attempt = 1; ; attempt++) {
    const reply = await callBedrock(system, [{ role: "user", content: message }], 1500, 0);
    inputTokens += reply.inputTokens;
    outputTokens += reply.outputTokens;
    try {
      return {
        model: BEDROCK_MODEL_DISPLAY,
        ...readJudgement(reply.text, input),
        first: input.first,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cost_usd: (inputTokens * PRICE_PER_MILLION.input + outputTokens * PRICE_PER_MILLION.output) / 1e6,
        seconds: (Date.now() - started) / 1000,
      };
    } catch (err) {
      // Once more, unless the first try took too long already.
      if (attempt > 1 || Date.now() - started > 20_000) throw err;
    }
  }
}
