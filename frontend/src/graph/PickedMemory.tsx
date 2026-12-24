import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { memoryType } from '../data/memoryTypes'
import type { GraphNodeT } from '../lib/api'
import { relationWords, type MapLink } from './relations'

function ago(createdAt: number, now: number): string {
  if (!createdAt) return ''
  const min = Math.floor((now - createdAt / 1000) / 60_000)
  if (min < 1) return 'saved just now'
  if (min < 60) return `saved ${min} min ago`
  return `saved ${Math.floor(min / 60)} h ago`
}

/** One memory with everything it is linked to, over the lower edge of the page. */
export default function PickedMemory({
  memory,
  whose,
  nodes,
  links,
  now,
  onPick,
}: {
  memory: GraphNodeT
  whose: string
  nodes: GraphNodeT[]
  links: MapLink[]
  now: number
  onPick: (id: string | null) => void
}) {
  const boxRef = useRef<HTMLElement>(null)
  // Closing it leads back to the memory it was opened from.
  useEffect(() => {
    const from = document.activeElement
    return () => {
      if (from instanceof HTMLElement) from.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => boxRef.current?.focus({ preventScroll: true }), [memory.id])
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const mine = links.filter((l) => l.a === memory.id || l.b === memory.id)
  const { label, color } = memoryType(memory.memory_type)
  return (
    <section
      ref={boxRef}
      tabIndex={-1}
      aria-label="The chosen memory"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-h-[60dvh] max-w-3xl overflow-y-auto rounded-t-2xl border border-b-0 border-zinc-600 bg-zinc-900 p-5 shadow-2xl outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-zinc-400">
          <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden />
          {[label, whose, ago(memory.created_at, now)].filter(Boolean).join(', ')}
        </p>
        <button
          onClick={() => onPick(null)}
          aria-label="Close this memory"
          className="-m-2 cursor-pointer rounded-lg p-2 text-zinc-400 hover:text-zinc-100"
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      <p className="mt-2 break-words text-lg font-semibold text-zinc-50">{memory.content}</p>
      {mine.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-400">MenteDB has not linked it to another memory.</p>
      ) : (
        <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
          {mine.map((l) => {
            const other = byId.get(l.a === memory.id ? l.b : l.a)
            if (!other) return null
            const words = relationWords(l, memory.id)
            return (
              <li key={l.key}>
                <button onClick={() => onPick(other.id)} className="w-full cursor-pointer py-2.5 text-left text-sm hover:text-emerald-200">
                  <span className={l.kind === 'replaces' ? 'text-amber-300' : l.kind === 'disagrees' ? 'text-red-300' : 'text-zinc-400'}>
                    {words[0].toUpperCase() + words.slice(1)}
                  </span>
                  <span className="mt-0.5 block break-words text-zinc-200">{other.content}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
