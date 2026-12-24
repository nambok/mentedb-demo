import { useCallback, useEffect, useRef, useState } from 'react'
import PersonPanel, { type Told, type Turn } from '../components/PersonPanel'
import { CARD, Failed, Page, SECONDARY } from '../components/ui'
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

  const started = shared !== 'no' || PERSON_IDS.some((id) => turns[id].length > 0)

  return (
    <Page
      title="Two people, one agent"
      about="Maya and Tom talk to the same agent. What one of them says is saved for that person alone. The agent gets one message at a time and no chat history, so all it knows comes from memory."
      aside={
        started && (
          <button onClick={startOver} className={SECONDARY}>
            Start over
          </button>
        )
      }
    >
      <div className="mt-7 grid items-start gap-4 md:grid-cols-2">
        <section
          aria-labelledby="shared-title"
          className={`${CARD} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between md:col-span-2`}
        >
          <div>
            <h2 id="shared-title" className="font-semibold">
              A fact for both
            </h2>
            <p role="status" className="mt-0.5 text-sm text-zinc-400">
              {shared === 'saved' ? sharedFact : 'Saved for the agent and not for one person, so it reaches Maya and Tom.'}
            </p>
            {sharedError && <Failed>{sharedError}</Failed>}
          </div>
          <button onClick={share} disabled={shared !== 'no'} className={SECONDARY}>
            {shared === 'saved' ? 'Saved for both' : shared === 'saving' ? 'Saving' : 'Save the team dinner for both'}
          </button>
        </section>
        {PERSON_IDS.map((id) => (
          <PersonPanel
            key={`${sessionId}-${id}`}
            person={PEOPLE[id]}
            turns={turns[id]}
            busy={busy[id]}
            told={told[id]}
            otherTold={told[PEOPLE[id].other]}
            shared={shared}
            sharedFact={sharedFact}
            saved={memories.filter((m) => m.person === id)}
            onSend={(message, kind) => void send(id, message, kind)}
          />
        ))}
      </div>
      <p className="mt-10 max-w-3xl text-sm text-zinc-400">
        Maya and Tom are made up. The answers come from Amazon Nova Lite. No other visitor sees these memories, and they are
        kept for about 3 hours.
      </p>
    </Page>
  )
}
