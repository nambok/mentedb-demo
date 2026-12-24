import { memoryType } from '../data/memoryTypes'

export interface ListedMemory {
  id?: string | null
  content: string
  type: string
  /** Shown after the kind of memory. */
  note?: string
}

/** Memories as plain lines, the same wherever a demo lists them. */
export default function MemoryList({ items, animate }: { items: ListedMemory[]; animate?: boolean }) {
  return (
    <ul className="space-y-2.5">
      {items.map((m, i) => {
        const { label, color } = memoryType(m.type)
        return (
          <li key={m.id ?? i} className={`flex gap-2.5 text-sm ${animate ? 'map-in' : ''}`}>
            <span className="mt-[7px] h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
            <span className="min-w-0">
              <span className="line-clamp-3 break-words leading-snug text-zinc-200">{m.content}</span>
              <span className="text-xs text-zinc-400">
                {label}
                {m.note ? `, ${m.note}` : ''}
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
