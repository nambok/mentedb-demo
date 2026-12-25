import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { whoseIs, type GraphNodeT } from '../lib/api'
import { memoryType } from '../data/memoryTypes'
import { relationWords, type MapLink } from './relations'

export interface Turn {
  id: string
  text: string
  answer: string | null
  /** `used` is null when the model did not say. */
  recalled: Array<{ id: string | null; content: string; memory_type: string; used: boolean | null }>
  saved: string[]
  replaced: Array<{ before: string; now: string }>
  /** Still waiting for what the engine saves behind its answer. */
  open: boolean
  answered: boolean
  /** The message only asked, so nothing new is expected from it. */
  question: boolean
  /** Its box and lines are drawn. */
  onMap: boolean
}

interface GraphPanelProps {
  nodes: GraphNodeT[]
  links: MapLink[]
  turn: Turn | null
  picked: GraphNodeT | null
  now: number
  onPick: (id: string | null) => void
}

function ago(createdAt: number, now: number): string {
  if (!createdAt) return ''
  const min = Math.floor((now - createdAt / 1000) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`
}

function Heading({ children, count }: { children: string; count?: number }) {
  return (
    <h2 className="flex items-baseline gap-2 text-sm font-semibold text-zinc-100">
      {children}
      {count !== undefined && <span className="text-xs font-normal text-zinc-400">{count}</span>}
    </h2>
  )
}

/** The old value and the new one, the way a person would write it down. */
function Change({ before, now }: { before: string; now: string }) {
  return (
    <dl className="rounded-xl border border-amber-400/25 bg-amber-400/[0.05] p-3 text-[13px] leading-snug">
      <div className="flex gap-3">
        <dt className="w-11 shrink-0 text-zinc-400">Before</dt>
        <dd className="text-zinc-400 line-through decoration-amber-400/70">{before}</dd>
      </div>
      <div className="mt-2 flex gap-3">
        <dt className="w-11 shrink-0 font-medium text-amber-300">Now</dt>
        <dd className="text-zinc-100">{now}</dd>
      </div>
    </dl>
  )
}

function MemoryButton({
  memory,
  note,
  onPick,
  struck,
}: {
  memory: { id: string | null; content: string; memory_type: string }
  note?: string
  onPick: (id: string) => void
  struck?: boolean
}) {
  const body = (
    <>
      <span
        className="mt-[5px] h-2 w-2 shrink-0 rounded-full"
        style={{ background: memoryType(memory.memory_type).color }}
        aria-hidden
      />
      <span className="min-w-0">
        <span className={`block text-[13px] leading-snug ${struck ? 'text-zinc-400 line-through' : 'text-zinc-200'}`}>
          {memory.content}
        </span>
        <span className="mt-0.5 block text-[11.5px] text-zinc-400">
          {memoryType(memory.memory_type).label}
          {note ? `, ${note}` : ''}
        </span>
      </span>
    </>
  )
  const id = memory.id
  if (!id) return <div className="flex gap-2.5 px-2 py-1.5">{body}</div>
  return (
    <button
      onClick={() => onPick(id)}
      className="flex w-full gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-emerald-400"
    >
      {body}
    </button>
  )
}

function Picked({
  memory,
  nodes,
  links,
  now,
  onPick,
}: Omit<GraphPanelProps, 'turn' | 'picked'> & { memory: GraphNodeT }) {
  const boxRef = useRef<HTMLElement>(null)
  useEffect(() => {
    boxRef.current?.focus({ preventScroll: true })
    boxRef.current?.parentElement?.scrollTo({ top: 0 })
  }, [memory.id])
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const mine = links.filter((l) => l.kind !== 'recalled' && (l.a === memory.id || l.b === memory.id))
  const when = ago(memory.created_at, now)
  return (
    <section
      ref={boxRef}
      tabIndex={-1}
      aria-label="Selected memory"
      className="fixed inset-x-0 bottom-0 z-30 max-h-[70dvh] overflow-y-auto rounded-t-2xl border border-zinc-700 bg-zinc-950 p-4 shadow-2xl outline-none! md:static md:max-h-none md:shrink-0 md:overflow-visible md:rounded-2xl md:border-zinc-800 md:bg-zinc-900/50 md:shadow-none"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 text-xs font-medium" style={{ color: memoryType(memory.memory_type).color }}>
          <span className="h-2 w-2 rounded-full bg-current" aria-hidden />
          {memoryType(memory.memory_type).label}
          <span className="font-normal text-zinc-400">
            {[whoseIs(memory), !memory.example && when && `saved ${when}`].filter(Boolean).join(', ')}
          </span>
        </p>
        <button
          onClick={() => onPick(null)}
          aria-label="Close this memory"
          className="-m-1.5 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X size={16} />
        </button>
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-zinc-50">{memory.content}</p>
      {mine.length === 0 ? (
        <p className="mt-3 text-[13px] text-zinc-400">MenteDB has not linked it to another memory.</p>
      ) : (
        <ul className="mt-3 space-y-1 border-t border-zinc-800 pt-3">
          {mine.map((l) => {
            const other = byId.get(l.a === memory.id ? l.b : l.a)
            if (!other) return null
            const words = relationWords(l, memory.id)
            return (
              <li key={l.key}>
                <button
                  onClick={() => onPick(other.id)}
                  className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-zinc-800/70 focus-visible:outline-2 focus-visible:outline-emerald-400"
                >
                  <span
                    className={`text-[11.5px] font-medium ${
                      l.kind === 'replaces' ? 'text-amber-300' : l.kind === 'disagrees' ? 'text-red-300' : 'text-zinc-400'
                    }`}
                  >
                    {words[0].toUpperCase() + words.slice(1)}
                    {l.kind === 'other' && l.score > 0 && l.score < 1 && `, score ${l.score.toFixed(2)}`}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-zinc-200">{other.content}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function ThisTurn({ turn, nodes, onPick }: { turn: Turn; nodes: GraphNodeT[]; onPick: (id: string) => void }) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const saved = turn.saved.map((id) => byId.get(id)).filter((n): n is GraphNodeT => !!n)
  // The model says which memories its answer rests on. When it did not, all of
  // them are listed alike.
  const told = turn.recalled.some((r) => r.used !== null)
  const used = turn.recalled.filter((r) => r.used)
  const rest = turn.recalled.filter((r) => !r.used)
  const list = (items: Turn['recalled']) => (
    <div className="-mx-2 mt-1">
      {items.map((r, i) => (
        <MemoryButton key={r.id ?? i} memory={{ ...r, id: r.id && byId.has(r.id) ? r.id : null }} onPick={onPick} />
      ))}
    </div>
  )
  return (
    <section aria-label="Your message">
      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4">
        <p className="text-[13px] text-zinc-400">{turn.text}</p>
        {turn.answer ? (
          <p className="mt-2 text-[15px] leading-relaxed text-zinc-50">{turn.answer}</p>
        ) : (
          <p className={`mt-2 text-sm ${turn.answered ? 'text-zinc-300' : 'map-wait text-emerald-300'}`}>
            {turn.answered ? 'No answer came through this time. What was recalled and saved is below.' : 'Looking through its memories'}
          </p>
        )}
      </div>
      {turn.answered && (
        <div className="mt-4 space-y-4">
          {turn.recalled.length === 0 && (
            <div>
              <Heading>Recalled</Heading>
              <p className="mt-1 text-[13px] text-zinc-400">Nothing it knew fitted this message.</p>
            </div>
          )}
          {told && (
            <div>
              <Heading count={used.length}>Used in the answer</Heading>
              {used.length > 0 ? list(used) : <p className="mt-1 text-[13px] text-zinc-400">It used none of them.</p>}
            </div>
          )}
          {rest.length > 0 && (
            <div>
              <Heading count={rest.length}>{told ? 'Also recalled' : 'Recalled'}</Heading>
              {list(rest)}
            </div>
          )}
          {(!turn.question || saved.length > 0) && (
            <div>
              <Heading count={saved.length}>Saved</Heading>
              {saved.length === 0 ? (
                <p className={`mt-1 text-[13px] text-zinc-400 ${turn.open ? 'map-wait' : ''}`}>
                  {turn.open ? 'Reading your message for facts' : 'Nothing new so far.'}
                </p>
              ) : (
                <div className="-mx-2 mt-1">
                  {saved.map((n) => (
                    <MemoryButton key={n.id} memory={n} onPick={onPick} />
                  ))}
                </div>
              )}
            </div>
          )}
          {turn.replaced.length > 0 && (
            <div>
              <Heading count={turn.replaced.length}>Replaced by your message</Heading>
              <div className="mt-2 space-y-2">
                {turn.replaced.map((r, i) => (
                  <Change key={i} {...r} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export default function GraphPanel({ nodes, links, turn, picked, now, onPick }: GraphPanelProps) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const replacedIds = new Set(links.filter((l) => l.kind === 'replaces').map((l) => l.b))
  const shownInTurn = new Set(turn?.replaced.map((r) => r.before))
  const changes = links
    .filter((l) => l.kind === 'replaces')
    .map((l) => ({ key: l.key, before: byId.get(l.b), now: byId.get(l.a) }))
    .filter((c): c is { key: string; before: GraphNodeT; now: GraphNodeT } => !!c.before && !!c.now)
    .filter((c) => !!picked || !shownInTurn.has(c.before.content))
  return (
    <>
      {picked ? (
        <Picked memory={picked} nodes={nodes} links={links} now={now} onPick={onPick} />
      ) : (
        turn && <ThisTurn turn={turn} nodes={nodes} onPick={onPick} />
      )}
      {changes.length > 0 && (
        <section>
          <Heading>What replaced what</Heading>
          <div className="mt-2 space-y-2">
            {changes.slice(0, 3).map((c) => (
              <Change key={c.key} before={c.before.content} now={c.now.content} />
            ))}
          </div>
        </section>
      )}
      {nodes.length > 0 && (
        <section>
          <Heading count={nodes.length}>All memories</Heading>
          <ul className="-mx-2 mt-1">
            {[...nodes]
              .sort((a, b) => b.created_at - a.created_at)
              .map((n) => (
                <li key={n.id}>
                  <MemoryButton
                    memory={n}
                    struck={replacedIds.has(n.id)}
                    note={[whoseIs(n), n.example ? '' : ago(n.created_at, now), replacedIds.has(n.id) ? 'replaced' : '']
                      .filter(Boolean)
                      .join(', ')}
                    onPick={onPick}
                  />
                </li>
              ))}
          </ul>
        </section>
      )}
    </>
  )
}
