// What each side of the long conversation demo sends to the model. The API builds
// its requests with this, and the page the sizes of its chart, so both speak of the
// same text.

import type { Exchange } from '../data/longConversation'

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

export interface Prompt {
  system: string
  messages: Message[]
}

/** Exchanges of the current conversation that go along beside the memories. */
export const RECENT_EXCHANGES = 3

const INSTRUCTIONS = [
  'You are the assistant of Ines and work with her on a project.',
  'Answer her last message from what you have here: the messages of this conversation and the',
  'memories listed below, if there are any. If they do not hold the answer, say that you do not',
  'know it. Never guess.',
  'When something was changed later on, only the latest state counts.',
  'Keep to what she has said about how she wants things written.',
  'Answer in at most 120 words.',
].join('\n')

const asMessages = (exchanges: Exchange[]): Message[] =>
  exchanges.flatMap((e) => [
    { role: 'user' as const, content: e.user },
    { role: 'assistant' as const, content: e.agent },
  ])

/** The same instructions for both sides; only what follows them differs. */
function prompt(memories: string[], earlier: Exchange[], message: string): Prompt {
  const listed = memories.length ? memories.map((m) => `- ${m}`).join('\n') : '(none)'
  return {
    system: `${INSTRUCTIONS}\n\nMemories, oldest first:\n${listed}`,
    messages: [...asMessages(earlier), { role: 'user', content: message }],
  }
}

/** Everything said so far goes along. */
export const promptWithHistory = (soFar: Exchange[], message: string): Prompt =>
  prompt([], soFar, message)

/** The memories for this message go along, and the end of the current conversation. */
export const promptWithMemories = (memories: string[], current: Exchange[], message: string): Prompt =>
  prompt(memories, current.slice(-RECENT_EXCHANGES), message)

export const promptChars = (p: Prompt): number =>
  p.system.length + p.messages.reduce((sum, m) => sum + m.content.length, 0)

/** The usual rule of thumb. Only for sizes nobody has measured, and shown as such. */
export const estimateTokens = (chars: number): number => Math.ceil(chars / 4)

/** Written while the conversation was loaded into MenteDB, one entry per message. */
export interface ConversationRecord {
  exchanges: Array<{
    /** What MenteDB returned for this message, before it was stored. */
    memories: number
    memory_chars: number
    /** Counted by the model. Absent when the loading did not measure. */
    input_tokens?: { without: number; with: number }
    stored: boolean
  }>
  /** The suggested questions, answered both ways once everything was loaded. */
  examples?: LongExample[]
}

export interface LongExample {
  question: string
  new_conversation: boolean
  /** When it was answered, in milliseconds. */
  at: number
  answer: LongAnswer
}

export interface LongSide {
  answer: string
  /** Tokens as the model counted them. */
  input_tokens: number
  output_tokens: number
  cost_usd: number
  model_seconds: number
}

export interface LongMemorySide extends LongSide {
  memory_seconds: number
  memories: Array<{ content: string; type: string; reason: string }>
}

export interface LongAnswer {
  model: string
  price_per_million: { input: number; output: number }
  without: LongSide | { error: string }
  with: LongMemorySide | { error: string }
}
