import codex from "./agent-files/codex.md";
import kiali from "./agent-files/kiali.md";
import temporal from "./agent-files/temporal.md";

export interface AgentFilePreset {
  /** The agent whose memory holds the rules of the file. */
  agent_key: string;
  /** The whole file, word for word. See agent-files/SOURCES.md. */
  text: string;
  /** Told to both sides alike, so neither has to guess what it works in. */
  repository: string;
}

export const AGENT_FILE_PRESETS: Record<string, AgentFilePreset> = {
  codex: {
    agent_key: "af-preset:codex",
    text: codex,
    repository: "The repository is openai/codex. Its main language is Rust.",
  },
  kiali: {
    agent_key: "af-preset:kiali",
    text: kiali,
    repository: "The repository is kiali/kiali. Its main languages are Go for the server and TypeScript for the web interface.",
  },
  temporal: {
    agent_key: "af-preset:temporal",
    text: temporal,
    repository: "The repository is temporalio/temporal. Its main language is Go.",
  },
};

/** The same words for both sides. Only the rules under them differ. */
export function agentFilePrompt(repository: string, rules: string): string {
  return [
    "You are a coding agent working in a repository.",
    repository,
    "Follow the repository rules below exactly where they apply.",
    "Be concise: produce the artifact or answer asked for, nothing else.",
    "You see the task and these rules, not the code. Do not claim to have found, changed, tested or run anything",
    "nobody told you about, and do not make up causes, issue numbers or file names. Where a detail is missing, say in a few",
    "words what belongs there.",
    "",
    "Repository rules:",
    rules,
  ]
    .filter((line, i) => line || i === 7)
    .join("\n");
}
