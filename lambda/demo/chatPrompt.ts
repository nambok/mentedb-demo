/** What the engine sent for a message. */
export interface Recalled {
  content: string;
  /** Microseconds since 1970. */
  created_at?: string | number;
}

// The same words for both sides of the chat, so only the memories differ.
export const CHAT_STYLE = [
  "You are a helpful assistant in a chat.",
  "Answer the message itself, in at most 110 words. Say the most useful thing first.",
  "When the user only tells you something, confirm it in one or two sentences and add at most one remark that matters for them.",
  "No general tips nobody asked for, no closing phrases, no headings, and no code unless the user asks for code.",
  "Do not invent facts about the user. Do not say that something was done which nobody told you.",
  "When you do not know something about the user, say so in plain words, and never write a placeholder for it.",
].join("\n");

/** One line each, with the time it was learned. */
export function memoryLines(memories: Recalled[]): string {
  if (!memories.length) return "(none)";
  return memories
    .map((m) => {
      const at = Number(m.created_at) / 1000;
      const learned = at > 0 ? `[${new Date(at).toISOString().slice(0, 19).replace("T", " ")}] ` : "";
      return `- ${learned}${m.content}`;
    })
    .join("\n");
}

const newestLast = (memories: Recalled[]) =>
  [...memories].sort((a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0));

/** What stands before the first message of the conversation. A small model goes by
 *  what it reads last, so the newest comes last, and then how to use it all. */
export function memoryPrompt(facts: Recalled[], ownWords: Recalled[]): string {
  return [
    "You remember this user from earlier conversations. What you remember is below, with the time it was learned.",
    "Use what bears on the message, and name it, so the answer fits this user and not anybody.",
    "When the user asks what to use or do, start from what they already have and what went wrong for them before.",
    "Never say that you remember something that is neither below nor in this conversation.",
    '"The user" in a memory is the person you are talking to.',
    "",
    "Facts, the newest last:",
    memoryLines(newestLast(facts)),
    "",
    "What the user wrote in earlier conversations, word for word, the newest last:",
    memoryLines(newestLast(ownWords)),
    "",
    "How to use this for the next message:",
    "- For the thing the message is about, go by the newest you have. What the user wrote last is newer than the facts, and this conversation is newer than all of the above.",
    "- What the user said about their project counts, not what they usually use or used before.",
    "- Name the project or product, the tools and the plans above that bear on the message.",
    "",
    "The conversation begins here. The user writes:",
    "",
  ].join("\n");
}
