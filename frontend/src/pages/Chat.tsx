import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AnswerCard,
  AnswerToCome,
  CARD,
  Change,
  Choice,
  FIELD,
  Failed,
  LINK,
  Markdown,
  PRIMARY,
  Page,
  SECONDARY,
} from '../components/ui'
import { NUM, count } from '../lib/format'
import MemoryList from '../components/MemoryList'
import { REASON_LABEL } from '../data/memoryTypes'
import { PERSONAS, type PersonaId } from '../data/scenarios'
import { getMemories, seedPersona, sendChat, type ChatResponse, type Memory } from '../lib/api'
import { watchMemories, type SaveState } from '../lib/watchMemories'

const messageOf = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.'

type SideResult = ChatResponse | { error: string }
const isAnswer = (side: SideResult | undefined): side is ChatResponse => !!side && !('error' in side)

interface Turn {
  id: string
  conversation: string
  message: string
  without?: SideResult
  with?: SideResult
  save: SaveState
  saved: Memory[]
}

/** Recalled memories shown at once, the rest on demand. */
const SHOWN = 5

const SAVE_NOTE: Record<SaveState, string> = {
  idle: '',
  saving: 'Reading your message for facts',
  saved: '',
  none: 'No new fact came out of this message.',
  failed: 'What was saved could not be read just now.',
}

/** One side's own part of the conversation: a side never sees what the other
 *  one said, and a message it could not answer is left out. */
function historyOf(turns: Turn[], side: 'with' | 'without') {
  return turns.flatMap((t) => {
    const answer = t[side]
    return isAnswer(answer) && answer.response
      ? [
          { role: 'user' as const, content: t.message },
          { role: 'assistant' as const, content: answer.response },
        ]
      : []
  })
}

function Side({ memory, side, sent }: { memory?: boolean; side: SideResult | undefined; sent: string }) {
  return (
    <AnswerCard
      title={memory ? 'With MenteDB' : 'Without memory'}
      sent={isAnswer(side) && side.input_tokens ? `${sent}, ${NUM.format(side.input_tokens)} tokens` : sent}
      memory={memory}
    >
      {!side ? (
        <AnswerToCome label="Waiting for this answer" />
      ) : isAnswer(side) ? (
        <div className="mt-4">
          <Markdown>{side.response || 'The model sent an empty answer.'}</Markdown>
        </div>
      ) : (
        <Failed>{side.error}</Failed>
      )}
    </AnswerCard>
  )
}

function Memories({ turn }: { turn: Turn }) {
  if (!turn.with) return <p className="text-sm text-zinc-400">Looking through its memories</p>
  if (!isAnswer(turn.with)) return null
  const recalled = turn.with.memories_used.map((m) => ({ ...m, note: REASON_LABEL[m.reason ?? ''] }))
  const replaced = turn.saved.flatMap((m) => m.replaces.map((old) => ({ id: old.id, before: old.content, now: m.content })))
  return (
    <div className="space-y-6">
      {replaced.length > 0 && (
        <section>
          <h4 className="mb-2 text-sm font-semibold text-zinc-100">Replaced by your message</h4>
          <div className="space-y-3">
            {replaced.map((r) => (
              <Change key={r.id} before={r.before} now={r.now} />
            ))}
          </div>
        </section>
      )}
      <section role="status">
        <h4 className="mb-2 text-sm font-semibold text-zinc-100">Saved from your message</h4>
        {turn.saved.length > 0 ? (
          <MemoryList animate items={turn.saved.map((m) => ({ id: m.id, content: m.content, type: m.memory_type }))} />
        ) : (
          <p className="text-sm text-zinc-400">{SAVE_NOTE[turn.save]}</p>
        )}
      </section>
      <section>
        <h4 className="mb-2 text-sm font-semibold text-zinc-100">
          Recalled for the answer <span className="font-normal text-zinc-400">{recalled.length}</span>
        </h4>
        {recalled.length > 0 ? (
          <>
            <MemoryList items={recalled.slice(0, SHOWN)} />
            {recalled.length > SHOWN && (
              <details className="mt-3 text-sm">
                <summary className="w-fit cursor-pointer text-zinc-400 hover:text-zinc-200">
                  {recalled.length - SHOWN} more
                </summary>
                <div className="mt-3">
                  <MemoryList items={recalled.slice(SHOWN)} />
                </div>
              </details>
            )}
          </>
        ) : (
          <p className="text-sm text-zinc-400">Nothing it knew fitted this message.</p>
        )}
      </section>
    </div>
  )
}

export default function Chat() {
  const [persona, setPersona] = useState<PersonaId>('developer')
  const [sessionId, setSessionId] = useState<string>(() => crypto.randomUUID())
  const [conversation, setConversation] = useState<string>(() => crypto.randomUUID())
  const [turns, setTurns] = useState<Turn[]>([])
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')

  // What the engine holds for this session. The ref is the same list for the
  // callbacks, so the next look can tell which facts are new.
  const [memories, setMemories] = useState<Memory[]>([])
  const knownRef = useRef<Memory[]>([])
  const [seeding, setSeeding] = useState(true)
  const [seedError, setSeedError] = useState('')

  // Everything started in this session ends with it, and one look for new facts
  // ends when the next message goes out.
  const sessionRef = useRef<AbortController | null>(null)
  const watchRef = useRef<AbortController | null>(null)

  const show = useCallback((all: Memory[]) => {
    const old = new Set([...knownRef.current, ...all].flatMap((m) => m.replaces.map((r) => r.id)))
    // What was replaced is remembered here, a later look does not say it again.
    const replaces = new Map(knownRef.current.map((m) => [m.id, m.replaces]))
    knownRef.current = all.map((m) => (m.replaces.length ? m : { ...m, replaces: replaces.get(m.id) ?? [] }))
    setMemories(knownRef.current.filter((m) => !old.has(m.id)))
  }, [])

  const begin = useCallback(
    async (session: string, who: PersonaId) => {
      sessionRef.current?.abort()
      watchRef.current?.abort()
      const controller = new AbortController()
      sessionRef.current = controller
      knownRef.current = []
      setMemories([])
      setSeedError('')
      setSeeding(who !== 'fresh')
      if (who === 'fresh') return
      try {
        await seedPersona(session, who)
        const all = await getMemories(session, { signal: controller.signal })
        if (!controller.signal.aborted) show(all)
      } catch (err) {
        if (!controller.signal.aborted) setSeedError(messageOf(err))
      } finally {
        if (!controller.signal.aborted) setSeeding(false)
      }
    },
    [show],
  )

  const startedRef = useRef(false)
  useEffect(() => {
    if (!startedRef.current) {
      startedRef.current = true
      void begin(sessionId, persona)
    }
  }, [begin, sessionId, persona])
  useEffect(
    () => () => {
      watchRef.current?.abort()
    },
    [],
  )

  // A new session each time, so what one persona knows never reaches another.
  const startOver = (who: PersonaId) => {
    const session = crypto.randomUUID()
    setSessionId(session)
    setConversation(crypto.randomUUID())
    setPersona(who)
    setTurns([])
    setStep(0)
    setBusy(false)
    setInput('')
    void begin(session, who)
  }

  const newConversation = () => {
    setConversation(crypto.randomUUID())
    if (steps[step]?.kind === 'new') setStep(step + 1)
  }

  const send = async (raw: string, fromStep: boolean) => {
    const message = raw.trim()
    const signal = sessionRef.current?.signal
    if (!message || busy || seeding || !signal || signal.aborted) return
    watchRef.current?.abort()
    const id: string = crypto.randomUUID()
    const update = (change: Partial<Turn>) => {
      if (!signal.aborted) setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...change } : t)))
    }
    const before = turns.filter((t) => t.conversation === conversation)
    const ask = async (side: 'with' | 'without') => {
      let result: SideResult
      try {
        result = await sendChat({
          messages: [...historyOf(before, side), { role: 'user', content: message }],
          session_id: sessionId,
          conversation_id: conversation,
          mode: side === 'with' ? 'with_memory' : 'without_memory',
        })
      } catch (err) {
        result = { error: messageOf(err) }
      }
      update({ [side]: result })
      return isAnswer(result)
    }

    setBusy(true)
    setInput('')
    setTurns((all) => [...all, { id, conversation, message, save: 'idle', saved: [] }])
    const known = knownRef.current
    const [answered] = await Promise.all([ask('with'), ask('without')])
    if (signal.aborted) return
    setBusy(false)
    if (!answered) return
    if (fromStep) setStep((n) => n + 1)

    const controller = new AbortController()
    watchRef.current = controller
    update({ save: 'saving' })
    try {
      const save = await watchMemories({
        sessionId,
        known,
        signal: AbortSignal.any([controller.signal, signal]),
        onChange: ({ memories: all, added }) => {
          show(all)
          update({ saved: added })
        },
      })
      update({ save })
    } catch {
      // Ended by the next message, by starting over or by leaving the page.
      update({ save: 'idle' })
    }
  }

  const { name, steps } = PERSONAS[persona]
  const next = steps[step]
  const newestFirst = [...turns].reverse()
  const talking = turns.some((t) => t.conversation === conversation)

  return (
    <Page
      title="The same chat with and without memory"
      about="Every message goes to the same model twice. One side also gets what MenteDB remembers about you. Tell it something, start a new conversation, and ask again."
    >
      <section aria-label="Who is talking, and what to say" className="mt-7">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Choice
            label="Who is talking"
            options={Object.entries(PERSONAS).map(([id, p]) => ({ id: id as PersonaId, name: p.name }))}
            value={persona}
            onChange={startOver}
          />
          <p className="text-sm text-zinc-400">
            {seeding
              ? 'Loading what it already knows'
              : persona === 'fresh'
                ? 'It knows nothing about you yet.'
                : `You talk as a ${name.toLowerCase()} whom it has met before.`}
          </p>
        </div>
        {seedError && <Failed retry={() => startOver(persona)}>{seedError}</Failed>}

        <div className={`${CARD} mt-4`}>
          {next ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm text-zinc-400">
                  Step {step + 1} of {steps.length}. {next.hint}
                </p>
                <p className="mt-1 text-lg font-semibold text-zinc-100">
                  {next.kind === 'new' ? 'Start a new conversation' : next.message}
                </p>
              </div>
              <button
                onClick={() => (next.kind === 'new' ? newConversation() : void send(next.message, true))}
                disabled={busy || seeding || !!seedError}
                className={PRIMARY}
              >
                {busy ? 'Answering' : next.kind === 'new' ? 'Start it' : 'Send it'}
              </button>
            </div>
          ) : (
            <p className="text-zinc-200">That was the last step. Write something of your own, or choose somebody else.</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send(input, false)
            }}
            className="mt-4 flex flex-wrap gap-2 border-t border-zinc-800 pt-4 sm:flex-nowrap"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Your own message"
              maxLength={600}
              placeholder="Or write something of your own"
              className={FIELD}
            />
            <button type="submit" disabled={busy || seeding || !input.trim()} className={SECONDARY}>
              Send
            </button>
            <button type="button" onClick={newConversation} disabled={busy || !talking} className={SECONDARY}>
              New conversation
            </button>
          </form>
        </div>
      </section>

      {!talking && turns.length > 0 && (
        <p role="status" className="mt-7 text-lg font-semibold text-emerald-300">
          A new conversation. Both sides have lost the chat, and only MenteDB still has{' '}
          {count(memories.length, 'memory', 'memories')}.
        </p>
      )}

      {turns.length === 0 && !seeding && memories.length > 0 && (
        <section aria-labelledby="known" className="mt-8">
          <h2 id="known" className="text-lg font-semibold">
            What it already knows about you
          </h2>
          <div className="mt-4 [&_ul]:grid [&_ul]:gap-x-8 [&_ul]:gap-y-4 [&_ul]:space-y-0 sm:[&_ul]:grid-cols-2 lg:[&_ul]:grid-cols-3">
            <MemoryList items={memories.map((m) => ({ id: m.id, content: m.content, type: m.memory_type }))} />
          </div>
        </section>
      )}

      <div aria-live="polite" className="mt-8 space-y-12">
        {newestFirst.map((t, i) => {
          const inside = turns.filter((o) => o.conversation === t.conversation)
          const place = inside.indexOf(t)
          const recalled = isAnswer(t.with) ? t.with.memories_used.length : null
          const history = place ? 'this conversation' : 'the message'
          const opens = place === 0 && turns.indexOf(t) > 0
          return (
            <article key={t.id}>
              <h2 className="text-lg font-semibold text-zinc-100">{t.message}</h2>
              {opens && <p className="mt-1 text-sm text-zinc-400">The first message of a new conversation</p>}
              <div className={`mt-4 grid items-start gap-4 md:grid-cols-2 ${i === 0 ? 'xl:grid-cols-[1fr_1fr_320px]' : ''}`}>
                <Side side={t.without} sent={`Sent: ${history}`} />
                <Side
                  memory
                  side={t.with}
                  sent={recalled === null ? `Sent: ${history} and what fits it` : `Sent: ${history} and ${recalled ? count(recalled, 'memory', 'memories') : 'no memory'}`}
                />
                {i === 0 ? (
                  <aside aria-label="What memory did" className="md:col-span-2 xl:col-span-1 xl:pl-2">
                    <Memories turn={t} />
                  </aside>
                ) : (
                  <details className="text-sm md:col-span-2">
                    <summary className="w-fit cursor-pointer text-zinc-300 hover:text-zinc-100">What memory did here</summary>
                    <div className="mt-4 max-w-2xl">
                      <Memories turn={t} />
                    </div>
                  </details>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {turns.length > 0 && memories.length > 0 && (
        <details className="mt-12 border-t border-zinc-800 pt-6">
          <summary className="w-fit cursor-pointer text-lg font-semibold">
            All it knows about you <span className="font-normal text-zinc-400">{memories.length}</span>
          </summary>
          <div className="mt-4 [&_ul]:grid [&_ul]:gap-x-8 [&_ul]:gap-y-4 [&_ul]:space-y-0 sm:[&_ul]:grid-cols-2 lg:[&_ul]:grid-cols-3">
            <MemoryList items={memories.map((m) => ({ id: m.id, content: m.content, type: m.memory_type }))} />
          </div>
        </details>
      )}

      <p className="mt-10 max-w-3xl text-sm text-zinc-400">
        The answers come from Amazon Nova Lite. The first memories are examples. The rest is saved from your messages, a
        few seconds after each answer, and kept for about 3 hours.{' '}
        {turns.length > 0 && (
          <button onClick={() => startOver(persona)} className={LINK}>
            Start over
          </button>
        )}
      </p>
    </Page>
  )
}
