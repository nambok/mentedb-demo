import { useState } from 'react'
import type { Memory, ReceivedMemory } from '../lib/api'
import { PEOPLE, type PersonScript, type StepKind } from '../data/twoPeople'
import MemoryList from './MemoryList'
import { CARD, FIELD, Failed, SECONDARY, Suggestion } from './ui'

export interface Turn {
  message: string
  answer?: string
  error?: string
  memories: ReceivedMemory[]
}

/** Whether a fact has been told, and whether it can be asked about. `late` is
 *  told but not seen in memory in time: the visitor may go on anyway. */
export type Told = 'no' | 'saving' | 'saved' | 'late'

const canAsk = (told: Told) => told === 'saved' || told === 'late'

const ownerOf = ({ owner }: ReceivedMemory) =>
  owner === 'shared' ? 'for both' : owner ? `only ${PEOPLE[owner].name}'s` : undefined

interface PersonPanelProps {
  person: PersonScript
  turns: Turn[]
  busy: boolean
  told: Told
  otherTold: Told
  shared: Told
  sharedFact: string
  saved: Memory[]
  onSend: (message: string, kind?: StepKind) => void
}

export default function PersonPanel({ person, turns, busy, told, otherTold, shared, sharedFact, saved, onSend }: PersonPanelProps) {
  const [text, setText] = useState('')
  const { name } = person

  /** Why a step cannot be used yet, empty when it can. */
  const waitsFor = (kind: StepKind): string => {
    if (kind === 'tell') return ''
    const [state, first] =
      kind === 'own'
        ? [told, `after ${name} has said it`]
        : kind === 'other'
          ? [otherTold, `after ${PEOPLE[person.other].name} has said it`]
          : [shared, 'after it is saved for both']
    if (canAsk(state)) return ''
    return state === 'saving' ? 'in a moment, it is being saved' : first
  }

  const known = [
    ...saved.map((m) => ({ id: m.id, content: m.content, type: m.memory_type, note: `only ${name}'s` })),
    ...(sharedFact ? [{ id: 'shared', content: sharedFact, type: 'semantic', note: 'for both' }] : []),
  ]

  return (
    <section aria-labelledby={`${person.id}-title`} className={`${CARD} flex min-w-0 flex-col`}>
      <h2 id={`${person.id}-title`} className={`text-xl font-semibold ${person.tone.text}`}>
        {name}
      </h2>
      <div role="status" className="mt-3 min-h-16">
        <h3 className="mb-2 text-sm text-zinc-400">What the agent can know when it talks to {name}</h3>
        {known.length > 0 && <MemoryList items={known} animate />}
        {told === 'saving' && <p className="mt-2 text-sm text-zinc-400 motion-safe:animate-pulse">Saving what {name} said</p>}
        {told === 'late' && (
          <p className="mt-2 text-sm text-amber-200">
            Saving takes longer than usual. You can go on, but the agent may not have it yet.
          </p>
        )}
        {told === 'no' && known.length === 0 && <p className="text-sm text-zinc-200">Nothing yet</p>}
      </div>

      <ul className="mt-5 grid gap-2">
        {person.steps.map((step) => {
          const wait = waitsFor(step.kind)
          return (
            <li key={step.kind} className="grid">
              <Suggestion
                onClick={() => onSend(step.message, step.kind)}
                disabled={busy || wait !== '' || (step.kind === 'tell' && told !== 'no')}
              >
                {step.message}
                {wait && <span className="block text-xs text-zinc-400">You can ask {wait}</span>}
              </Suggestion>
            </li>
          )
        })}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (busy || text.trim().length < 2) return
          onSend(text.trim())
          setText('')
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={400}
          aria-label={`Write as ${name}`}
          placeholder={`Or write as ${name}`}
          className={FIELD}
        />
        <button type="submit" disabled={busy || text.trim().length < 2} aria-label={`Send as ${name}`} className={SECONDARY}>
          Send
        </button>
      </form>

      <ol aria-label={`Conversation with ${name}, the latest first`} aria-live="polite" className="mt-6 space-y-6">
        {[...turns].reverse().map((turn, i) => (
          <li key={turns.length - i} className="border-t border-zinc-800 pt-5">
            <p className={`ml-auto w-fit max-w-[85%] break-words rounded-xl px-3 py-2 text-sm text-zinc-100 ${person.tone.soft}`}>
              <span className="sr-only">{name}: </span>
              {turn.message}
            </p>
            {turn.error ? (
              <Failed>{turn.error}</Failed>
            ) : turn.answer === undefined ? (
              <p className="mt-3 text-sm text-zinc-400 motion-safe:animate-pulse">The agent is answering</p>
            ) : (
              <>
                <p className="mt-3 whitespace-pre-wrap break-words text-lg font-semibold text-zinc-50">
                  <span className="sr-only">Agent: </span>
                  {turn.answer || 'The agent gave no answer.'}
                </p>
                {turn.memories.length === 0 ? (
                  <p className="mt-2 text-sm text-zinc-400">The agent got no memory for this.</p>
                ) : (
                  <details className="mt-2 text-sm" open={i === 0}>
                    <summary className="w-fit cursor-pointer text-zinc-400 hover:text-zinc-200">
                      Memories the agent got for this: {turn.memories.length}
                    </summary>
                    <div className="mt-3">
                      <MemoryList items={turn.memories.map((m) => ({ ...m, note: ownerOf(m) }))} />
                    </div>
                  </details>
                )}
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
