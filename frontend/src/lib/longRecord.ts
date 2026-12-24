import { SESSIONS, type Exchange } from '../data/longConversation'
import {
  estimateTokens,
  promptChars,
  promptWithHistory,
  promptWithMemories,
  type ConversationRecord,
} from './longPrompt'

export interface Point {
  session: number
  without: number
  /** Null while the conversation has not been loaded into MenteDB. */
  with: number | null
}

export interface Growth {
  points: Point[]
  measured: boolean
  loaded: boolean
}

/** Input tokens per message as the conversation grows, for both ways. Without the
 *  record it holds only what the text alone can tell. */
export function conversationGrowth(record?: ConversationRecord | null): Growth {
  const total = SESSIONS.reduce((n, s) => n + s.exchanges.length, 0)
  const loaded = record?.exchanges.length === total && record.exchanges.every((e) => e.stored)
  const measured = loaded && record.exchanges.every((e) => e.input_tokens)

  const soFar: Exchange[] = []
  const points: Point[] = []
  SESSIONS.forEach((s, session) =>
    s.exchanges.forEach((exchange, i) => {
      const entry = loaded ? record.exchanges[points.length] : undefined
      if (measured && entry?.input_tokens) {
        points.push({ session, ...entry.input_tokens })
      } else {
        points.push({
          session,
          without: estimateTokens(promptChars(promptWithHistory(soFar, exchange.user))),
          with: entry
            ? estimateTokens(
                entry.memory_chars + promptChars(promptWithMemories([], s.exchanges.slice(0, i), exchange.user)),
              )
            : null,
        })
      }
      soFar.push(exchange)
    }),
  )
  return { points, measured, loaded }
}
