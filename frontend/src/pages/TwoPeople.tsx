import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Loader2, RotateCcw, Users } from 'lucide-react'
import PersonPanel, { type Told, type Turn } from '../components/PersonPanel'
import { askAs, shareFact, type Memory, type PersonId } from '../lib/api'
import { watchMemories } from '../lib/watchMemories'
import { PEOPLE, PERSON_IDS, type StepKind } from '../data/twoPeople'

const NOBODY_BUSY: Record<PersonId, boolean> = { maya: false, tom: false }
const NOTHING_TOLD: Record<PersonId, Told> = { maya: 'no', tom: 'no' }
const NO_TURNS: Record<PersonId, Turn[]> = { maya: [], tom: [] }

const messageOf = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.'

export default function TwoPeople() {
  const [sessionId, setSessionId] = useState<string>(() => crypto.randomUUID())
  const [turns, setTurns] = useState(NO_TURNS)
  const [busy, setBusy] = useState(NOBODY_BUSY)
  const [told, setTold] = useState(NOTHING_TOLD)
  const [memories, setMemories] = useState<Memory[]>([])
  const knownRef = useRef<Memory[]>([])
  const [shared, setShared] = useState<Told>('no')
  const [sharedFact, setSharedFact] = useState('')
  const [sharedError, setSharedError] = useState('')

  // Everything started in this session ends with it.
  const sessionRef = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    sessionRef.current = controller
    return () => controller.abort()
  }, [sessionId])

  const startOver = () => {
    setSessionId(crypto.randomUUID())
    setTurns(NO_TURNS)
    setBusy(NOBODY_BUSY)
    setTold(NOTHING_TOLD)
    setMemories([])
    knownRef.current = []
    setShared('no')
    setSharedFact('')
    setSharedError('')
  }

  const send = useCallback(
    async (person: PersonId, message: string, kind?: StepKind) => {
      const signal = sessionRef.current?.signal
      if (!signal || signal.aborted) return
      const known = knownRef.current
      const finish = (turn: Partial<Turn>) =>
        setTurns((all) => ({
          ...all,
          [person]: all[person].map((t, i) => (i === all[person].length - 1 ? { ...t, ...turn } : t)),
        }))

      setBusy((b) => ({ ...b, [person]: true }))
      setTurns((all) => ({ ...all, [person]: [...all[person], { message, memories: [] }] }))
      try {
        const res = await askAs(sessionId, person, message)
        if (signal.aborted) return
        finish({ answer: res.response, memories: res.memories })
      } catch (err) {
        if (!signal.aborted) finish({ error: messageOf(err) })
        return
      } finally {
        if (!signal.aborted) setBusy((b) => ({ ...b, [person]: false }))
      }

      // Only the first step holds others back, so only it has to be waited for.
      if (kind !== 'tell') return
      setTold((t) => ({ ...t, [person]: 'saving' }))
      try {
        const state = await watchMemories({
          sessionId,
          known,
          signal,
          counts: (m) => m.person === person,
          onChange: ({ memories: all, added }) => {
            knownRef.current = all
            setMemories(all)
            if (added.some((m) => m.person === person)) {
              setTold((t) => ({ ...t, [person]: 'saved' }))
            }
          },
        })
        if (state !== 'saved') setTold((t) => ({ ...t, [person]: 'late' }))
      } catch {
        // Ended by starting over or leaving the page.
      }
    },
    [sessionId],
  )

  const share = async () => {
    const signal = sessionRef.current?.signal
    if (!signal || signal.aborted) return
    setShared('saving')
    setSharedError('')
    try {
      const { content } = await shareFact(sessionId)
      if (signal.aborted) return
      setSharedFact(content)
      setShared('saved')
    } catch (err) {
      if (signal.aborted) return
      setSharedError(messageOf(err))
      setShared('no')
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 2xl:max-w-[1440px]">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-zinc-200"
        >
          <ArrowLeft size={15} /> All demos
        </Link>
        <a href="https://mentedb.com" className="text-sm font-semibold text-zinc-300 hover:text-emerald-400">
          MenteDB
        </a>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-2 2xl:max-w-[1440px]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight">Two people, one agent</h1>
            <p className="mt-3 text-zinc-400">
              Maya and Tom talk to the same agent. What each of them says is saved for them alone. The
              agent sees one message at a time and no chat history, so all it knows about them comes from
              memory. Below each chat you see exactly which memories it received.
            </p>
          </div>
          <button
            onClick={startOver}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-sm text-zinc-300 transition-colors hover:text-zinc-100"
          >
            <RotateCcw size={13} /> Start over
          </button>
        </div>

        <section
          aria-labelledby="shared-title"
          className="mt-8 flex flex-col gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div className="flex items-start gap-3">
            <Users size={18} className="mt-0.5 shrink-0 text-emerald-400" aria-hidden />
            <div>
              <h2 id="shared-title" className="text-sm font-semibold text-zinc-100">
                A fact for both
              </h2>
              <p role="status" className="mt-0.5 text-sm text-zinc-400">
                {shared === 'saved'
                  ? `Saved without a user: ${sharedFact}`
                  : 'Saved without a user, it belongs to the agent, so both people get it.'}
              </p>
              {sharedError && (
                <p role="alert" className="mt-1 text-sm text-red-300">
                  {sharedError}
                </p>
              )}
            </div>
          </div>
          <button
            onClick={share}
            disabled={shared !== 'no'}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-medium text-zinc-950 transition-colors enabled:cursor-pointer enabled:hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-emerald-500/20 disabled:text-emerald-200"
          >
            {shared === 'saving' && <Loader2 size={14} className="animate-spin" aria-hidden />}
            {shared === 'saved' && <Check size={14} aria-hidden />}
            {shared === 'saved' ? 'Saved for both' : shared === 'saving' ? 'Saving' : 'Save the team dinner for both'}
          </button>
        </section>

        <div className="mt-6 grid items-start gap-6 md:grid-cols-2">
          {PERSON_IDS.map((id) => (
            <PersonPanel
              key={`${sessionId}-${id}`}
              person={PEOPLE[id]}
              turns={turns[id]}
              busy={busy[id]}
              told={told[id]}
              otherTold={told[PEOPLE[id].other]}
              shared={shared}
              saved={memories.filter((m) => m.person === id)}
              onSend={(message, kind) => void send(id, message, kind)}
            />
          ))}
        </div>

        <p className="mt-8 text-xs text-zinc-500">
          Maya and Tom are made up. Their memories stay in this browser session and are kept for about
          3 hours.
        </p>
      </main>
    </div>
  )
}
