import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { memoryType } from '../data/memoryTypes'
import { areNeighbours, groupsOf, type Group } from './layout'
import type { MapLink } from './relations'

export interface MapNode {
  id: string
  content: string
  memory_type: string
  /** What the latest message did with it. */
  state: 'used' | 'recalled' | 'saved' | null
  replaced: boolean
  /** Whose it is, in a word. */
  whose: string
}

const LINK_COLOR: Record<MapLink['kind'], string> = { replaces: '#fbbf24', disagrees: '#f87171', other: '#71717a' }
const STATE: Record<Exclude<MapNode['state'], null>, string> = {
  used: 'used in the answer',
  recalled: 'recalled',
  saved: 'just saved',
}

/** Sizes in pixels, from the room there is. */
function sizesFor(room: number) {
  const pad = room < 560 ? 12 : 20
  if (room < 560) return { pad, w: room - 2 * pad - 2, h: 112, gapX: 0, gapY: 52, most: 1 }
  // Two groups of two beside each other when that leaves them wide enough.
  const across = room >= 1000 ? 4 : 2
  const gapX = 100
  const w = Math.floor((room - (across / 2 - 1) * 16 - (across / 2) * (2 * pad + 2 + gapX)) / across)
  return { pad, w: Math.min(w, 340), h: 124, gapX, gapY: 60, most: Math.max(2, Math.floor((room - 2 * pad + gapX) / (Math.min(w, 340) + gapX))) }
}

function Card({
  node,
  faded,
  picked,
  onPick,
  className = '',
}: {
  node: MapNode
  faded: boolean
  picked: boolean
  onPick: () => void
  className?: string
}) {
  const { label, color } = memoryType(node.memory_type)
  const strong = node.state === 'used' || node.state === 'saved'
  const edge = picked
    ? 'border-zinc-100'
    : strong
      ? 'border-emerald-400 bg-emerald-500/10'
      : node.state === 'recalled'
        ? 'border-emerald-500/40'
        : 'border-zinc-700'
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={picked}
      className={`map-in flex w-full cursor-pointer flex-col overflow-hidden rounded-xl border bg-zinc-900 px-3.5 py-2.5 text-left transition-[opacity,border-color,background-color] duration-300 hover:border-zinc-400 ${edge} ${faded ? 'opacity-35' : ''} ${className}`}
    >
      <span className="flex w-full items-center gap-2 text-xs text-zinc-400">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
        <span className="truncate">
          {label}
          {node.whose && `, ${node.whose}`}
        </span>
        {(node.state || node.replaced) && (
          <span className={`ml-auto shrink-0 ${node.state ? 'text-emerald-300' : 'text-amber-300'}`}>
            {node.state ? STATE[node.state] : 'replaced'}
          </span>
        )}
      </span>
      <span
        className={`mt-1.5 line-clamp-3 break-words text-[15px] font-medium leading-snug ${
          node.replaced ? 'text-zinc-400 line-through decoration-amber-500 decoration-2' : 'text-zinc-100'
        }`}
      >
        {node.content}
      </span>
    </button>
  )
}

export default function GraphMap({
  nodes,
  links,
  picked,
  onPick,
}: {
  nodes: MapNode[]
  links: MapLink[]
  picked: string | null
  onPick: (id: string | null) => void
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  useLayoutEffect(() => {
    const el = frameRef.current
    if (!el) return
    const watch = new ResizeObserver(() => setRoom(el.clientWidth))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const size = sizesFor(room || 1100)
  const { groups, alone } = useMemo(() => groupsOf(nodes.map((n) => n.id), links, size.most), [nodes, links, size.most])
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const lit = picked ? new Set(links.flatMap((l) => (l.a === picked || l.b === picked ? [l.a, l.b] : [picked]))) : null

  const card = (id: string, className?: string) => {
    const node = byId.get(id)
    return (
      node && (
        <Card
          node={node}
          picked={picked === id}
          faded={!!lit && !lit.has(id)}
          onPick={() => onPick(picked === id ? null : id)}
          className={className}
        />
      )
    )
  }

  const { w, h, gapX, gapY, pad } = size
  const x = (col: number) => col * (w + gapX)
  const y = (row: number) => row * (h + gapY)

  const line = (group: Group, l: MapLink) => {
    const asked = l.a === picked || l.b === picked
    if (!asked && !areNeighbours(group, l)) return null
    // A replacement is read from the old memory to the new one.
    const [from, to] = l.kind === 'replaces' ? [l.b, l.a] : [l.a, l.b]
    const [a, b] = [group.at.get(from)!, group.at.get(to)!]
    const [ax, ay, bx, by] = [x(a.col) + w / 2, y(a.row) + h / 2, x(b.col) + w / 2, y(b.row) + h / 2]
    const [dx, dy] = [bx - ax, by - ay]
    // How far along the line it leaves one box and meets the other.
    const t = Math.min(w / 2 / Math.max(Math.abs(dx), 0.01), h / 2 / Math.max(Math.abs(dy), 0.01))
    const arrow = l.kind === 'replaces' ? 9 / Math.hypot(dx, dy) : 0
    const at = (k: number) => [ax + dx * k, ay + dy * k]
    const [[x1, y1], [x2, y2], [tx, ty]] = [at(t), at(1 - t - arrow), at(1 - t)]
    return {
      l,
      line: [x1, y1, x2, y2],
      tip: `translate(${tx} ${ty}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`,
      mid: [(x1 + tx) / 2, (y1 + ty) / 2],
      label: l.kind === 'replaces' ? 'replaced by' : l.label,
      faded: !!picked && !asked,
    }
  }

  return (
    <div ref={frameRef}>
      {room > 0 && (
        <>
          <div className="flex flex-wrap gap-4">
            {groups.map((g) => {
              const lines = g.links.map((l) => line(g, l)).filter((l) => l !== null)
              const [width, height] = [x(g.cols - 1) + w, y(g.rows - 1) + h]
              return (
                <div key={g.ids[g.ids.length - 1]} className="rounded-2xl border border-zinc-800 bg-zinc-900/30" style={{ padding: pad }}>
                  <div className="relative" style={{ width, height }}>
                    <svg className="absolute inset-0" width={width} height={height} aria-hidden>
                      {lines.map(({ l, line: [x1, y1, x2, y2], tip, faded }) => (
                        <g key={l.key} opacity={faded ? 0.2 : 1}>
                          <line
                            {...{ x1, y1, x2, y2 }}
                            stroke={LINK_COLOR[l.kind]}
                            strokeWidth={l.kind === 'other' ? 1.5 : 2}
                            strokeDasharray={l.kind === 'disagrees' ? '4 4' : undefined}
                          />
                          {l.kind === 'replaces' && <path d="M0 0L-10 5.5L-10 -5.5Z" fill={LINK_COLOR.replaces} transform={tip} />}
                        </g>
                      ))}
                    </svg>
                    {g.ids.map((id) => {
                      const { col, row } = g.at.get(id)!
                      return (
                        <div
                          key={id}
                          className="absolute left-0 top-0 transition-transform duration-500 motion-reduce:transition-none"
                          style={{ width: w, height: h, transform: `translate(${x(col)}px, ${y(row)}px)` }}
                        >
                          {card(id, 'h-full')}
                        </div>
                      )
                    })}
                    {lines.map(({ l, mid: [mx, my], label, faded }) => (
                      <span
                        key={l.key}
                        className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap bg-zinc-950 px-1.5 text-xs ${faded ? 'opacity-30' : ''}`}
                        style={{ left: mx, top: my, color: l.kind === 'other' ? '#d4d4d8' : LINK_COLOR[l.kind] }}
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
          {alone.length > 0 && (
            <section aria-labelledby="alone" className="mt-8">
              <h3 id="alone" className="text-sm text-zinc-400">
                Not linked to another memory yet
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 min-[1800px]:grid-cols-5">
                {alone.map((id) => (
                  <div key={id} className="grid">
                    {card(id)}
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
