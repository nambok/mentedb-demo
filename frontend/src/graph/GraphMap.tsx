import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  arrange,
  boxSize,
  chooseDetail,
  isNarrow,
  stack,
  DETAIL,
  type Area,
  type Box,
  type Detail,
  type LinkLabel,
} from './layout'
import type { MapLink } from './relations'
import { memoryType } from '../data/memoryTypes'

export interface MapNode {
  id: string
  content: string
  memory_type: string
  /** What this turn did with it. */
  state: 'said' | 'used' | 'recalled' | 'saved' | null
  replaced: boolean
  /** Who told it: we, this visitor, or another one. */
  whose: string
}

interface GraphMapProps {
  /** The ones that matter most first: they keep their words when room is short. */
  nodes: MapNode[]
  links: MapLink[]
  picked: string | null
  /** When set, everything else steps back. */
  lit: Set<string> | null
  still: boolean
  onPick: (id: string | null) => void
}

const LINK_COLOR: Record<MapLink['kind'], string> = {
  replaces: '#fbbf24',
  disagrees: '#f87171',
  recalled: '#34d399',
  other: '#71717a',
}
/** With more links than this, only those that say something special are named. */
const MAX_NAMED = 26
const labelWidth = (label: string) => Math.round(label.length * 6 + 16)

const TAG: Record<string, string> = { used: 'used in the answer', recalled: 'recalled', saved: 'just saved' }

/** Where the line from `from` to the middle of `box` meets the box. */
function edgePoint(box: Box, from: { x: number; y: number }) {
  const dx = from.x - box.x
  const dy = from.y - box.y
  const t = Math.min(
    1,
    (box.w / 2 + 3) / Math.max(Math.abs(dx), 0.01),
    (box.h / 2 + 3) / Math.max(Math.abs(dy), 0.01),
  )
  return { x: box.x + dx * t, y: box.y + dy * t }
}

export default function GraphMap({ nodes, links: allLinks, picked, lit, still, onPick }: GraphMapProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState<Area | null>(null)
  const [fontsReady, setFontsReady] = useState(false)
  const [hover, setHover] = useState<{ id: string; left: boolean; up: boolean } | null>(null)

  useLayoutEffect(() => {
    const el = frameRef.current
    if (!el) return
    const watch = new ResizeObserver(() => {
      setFrame((f) =>
        f && f.w === el.clientWidth && f.h === el.clientHeight ? f : { w: el.clientWidth, h: el.clientHeight },
      )
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    document.fonts?.load('500 13px Inter').then(() => setFontsReady(true), () => setFontsReady(true))
  }, [])

  const { area, sizes, fixed, links } = useMemo(() => {
    void fontsReady
    const sizes = new Map<string, { w: number; h: number; detail: Detail }>()
    if (!frame) return { area: null, sizes, fixed: null, links: allLinks }
    const texts = nodes.map((n) => n.content)
    const details = chooseDetail(texts, frame)
    nodes.forEach((n, i) => sizes.set(n.id, { ...boxSize(n.content, details[i], frame), detail: details[i] }))
    if (!isNarrow(frame.w)) return { area: frame, sizes, fixed: null, links: allLinks }
    const tellMost = allLinks
      .filter((l) => l.kind !== 'recalled')
      .sort((x, y) => Number(y.kind !== 'other') - Number(x.kind !== 'other'))
    const { at, h, joined } = stack(nodes.map((n) => n.id), sizes, tellMost, frame.w)
    return { area: { w: frame.w, h }, sizes, fixed: at, links: allLinks.filter((l) => joined.has(l.key)) }
  }, [nodes, allLinks, frame, fontsReady])

  const named = useCallback(
    (l: MapLink) => links.length <= MAX_NAMED || l.kind !== 'other' || l.a === picked || l.b === picked,
    [links.length, picked],
  )

  // Positions live outside React: the drawing loop writes them to the page.
  const boxesRef = useRef(new Map<string, Box>())
  const labelsRef = useRef(new Map<string, LinkLabel>())
  const shownRef = useRef(new Map<string, { x: number; y: number }>())
  const areaRef = useRef<Area | null>(null)
  const elRef = useRef(new Map<string, HTMLElement>())
  const pathRef = useRef(new Map<string, SVGPathElement>())
  const tipRef = useRef(new Map<string, SVGPathElement>())
  const loopRef = useRef(0)
  const dragRef = useRef<{ id: string; dx: number; dy: number; moved: boolean; x0: number; y0: number } | null>(null)

  const lastRef = useRef(0)

  const draw = useCallback((now: number) => {
    let moving = false
    const drag = dragRef.current
    if (drag?.moved && areaRef.current) {
      arrange([...boxesRef.current.values()], [...labelsRef.current.values()], areaRef.current, 3, 5)
      moving = true
    }
    // By the clock and not by the frame, so a slow computer draws fewer steps and
    // still arrives in half a second.
    const passed = Math.min(Math.max(now - lastRef.current, 8), 250)
    lastRef.current = now
    const ease = still ? 1 : 1 - Math.exp(-passed / 85)
    const step = (id: string, target: Box, el: HTMLElement | undefined) => {
      const at = shownRef.current.get(id) ?? { x: target.x, y: target.y }
      const k = drag?.id === id ? 1 : ease
      at.x += (target.x - at.x) * k
      at.y += (target.y - at.y) * k
      if (Math.abs(target.x - at.x) + Math.abs(target.y - at.y) > 0.4) moving = true
      else {
        at.x = target.x
        at.y = target.y
      }
      shownRef.current.set(id, at)
      if (el) {
        el.style.transform = `translate(${(at.x - target.w / 2).toFixed(1)}px, ${(at.y - target.h / 2).toFixed(1)}px)`
      }
      return at
    }
    for (const [id, box] of boxesRef.current) step(id, box, elRef.current.get(id))
    for (const [key, label] of labelsRef.current) {
      const mid = step(key, label, elRef.current.get(key))
      const a = shownRef.current.get(label.a)
      const b = shownRef.current.get(label.b)
      const boxB = boxesRef.current.get(label.b)
      const path = pathRef.current.get(key)
      if (!a || !b || !boxB || !path) continue
      // A curve through the words, so they always sit on their own line.
      const cx = 2 * mid.x - (a.x + b.x) / 2
      const cy = 2 * mid.y - (a.y + b.y) / 2
      const end = edgePoint({ ...boxB, x: b.x, y: b.y }, { x: cx, y: cy })
      path.setAttribute('d', `M${a.x} ${a.y}Q${cx} ${cy} ${end.x} ${end.y}`)
      const tip = tipRef.current.get(key)
      if (tip) {
        const turn = (Math.atan2(end.y - cy, end.x - cx) * 180) / Math.PI
        tip.setAttribute('transform', `translate(${end.x} ${end.y}) rotate(${turn})`)
      }
    }
    return moving
  }, [still])

  const run = useCallback(() => {
    cancelAnimationFrame(loopRef.current)
    const tick = (now: number) => {
      if (draw(now)) loopRef.current = requestAnimationFrame(tick)
    }
    lastRef.current = performance.now()
    tick(lastRef.current)
  }, [draw])
  useEffect(() => () => cancelAnimationFrame(loopRef.current), [])

  useLayoutEffect(() => {
    if (!area) return
    const old = boxesRef.current
    const before = areaRef.current
    const first = old.size === 0
    const boxes = new Map<string, Box>()
    const partner = new Map<string, string[]>()
    for (const l of links) {
      partner.set(l.a, [...(partner.get(l.a) ?? []), l.b])
      partner.set(l.b, [...(partner.get(l.b) ?? []), l.a])
    }
    nodes.forEach((n, i) => {
      const size = sizes.get(n.id)
      if (!size) return
      const was = old.get(n.id)
      let x: number
      let y: number
      if (was && before) {
        x = (was.x * area.w) / before.w
        y = (was.y * area.h) / before.h
      } else if (first) {
        // Sunflower order: the ones that matter most start in the middle.
        const r = Math.sqrt((i + 0.5) / nodes.length) * 0.46
        x = area.w * (0.5 + r * Math.cos(i * 2.4))
        y = area.h * (0.5 + r * Math.sin(i * 2.4))
      } else {
        const near = (partner.get(n.id) ?? []).map((id) => old.get(id)).filter((b): b is Box => !!b)
        x = near.length ? near.reduce((s, b) => s + b.x, 0) / near.length + (i % 2 ? 30 : -30) : area.w / 2
        y = near.length ? near.reduce((s, b) => s + b.y, 0) / near.length + 40 : area.h - size.h
        // It rises from where the message is written.
        shownRef.current.set(n.id, { x: area.w / 2, y: area.h })
      }
      const spot = fixed?.get(n.id) ?? { x, y }
      boxes.set(n.id, { id: n.id, ...spot, w: size.w, h: size.h, fixed: !!fixed })
    })
    const labels = new Map<string, LinkLabel>()
    for (const l of links) {
      const a = boxes.get(l.a)
      const b = boxes.get(l.b)
      if (!a || !b) continue
      const was = labelsRef.current.get(l.key)
      const shows = links.length <= MAX_NAMED || l.kind !== 'other'
      labels.set(l.key, {
        id: l.key,
        a: l.a,
        b: l.b,
        x: was?.x ?? (a.x + b.x) / 2,
        y: was?.y ?? (a.y + b.y) / 2,
        w: shows ? labelWidth(l.label) : 0,
        h: shows ? 20 : 0,
      })
    }
    boxesRef.current = boxes
    labelsRef.current = labels
    areaRef.current = area
    for (const id of [...shownRef.current.keys()]) {
      if (!boxes.has(id) && !labels.has(id)) shownRef.current.delete(id)
    }
    arrange([...boxes.values()], [...labels.values()], area, first ? 320 : 90, first ? 60 : 14)
    run()
  }, [nodes, links, sizes, area, fixed, run])

  const setEl = (id: string) => (el: HTMLElement | null) => {
    if (el) elRef.current.set(id, el)
    else elRef.current.delete(id)
  }

  // Always in the same order on the page: moving an element there would make it
  // arrive all over again.
  const steady = useMemo(() => [...nodes].sort((a, b) => (a.id < b.id ? -1 : 1)), [nodes])

  const litLink = (l: MapLink) => !lit || (lit.has(l.a) && lit.has(l.b))

  return (
    // The list beside the map holds the same memories for keyboard and screen
    // reader, so the drawing itself stays out of their way.
    <div
      ref={frameRef}
      aria-hidden
      data-graph-map
      className="relative w-full min-w-0 md:h-full"
      style={area && isNarrow(area.w) ? { height: area.h } : undefined}
      onClick={() => onPick(null)}
    >
      {area && (
        <>
          <svg className="absolute inset-0 h-full w-full overflow-visible">
            {links.map((l) => {
              const color = LINK_COLOR[l.kind]
              const on = litLink(l)
              const strong = l.kind !== 'other' || (lit && on)
              return (
                <g key={l.key} style={{ opacity: on ? (l.quiet ? 0.4 : 1) : 0.15, transition: 'opacity .3s' }}>
                  <path
                    ref={(el) => {
                      if (el) pathRef.current.set(l.key, el)
                      else pathRef.current.delete(l.key)
                    }}
                    fill="none"
                    stroke={color}
                    strokeWidth={strong ? 2 : 1.5}
                    strokeDasharray={l.kind === 'recalled' ? '5 6' : l.kind === 'disagrees' ? '3 4' : undefined}
                    className={l.kind === 'recalled' ? 'map-flow' : undefined}
                  />
                  {l.kind === 'replaces' && (
                    <path
                      ref={(el) => {
                        if (el) tipRef.current.set(l.key, el)
                        else tipRef.current.delete(l.key)
                      }}
                      d="M1 0L-9 5L-9 -5Z"
                      fill={color}
                    />
                  )}
                </g>
              )
            })}
          </svg>

          {links.map(
            (l) =>
              named(l) && (
                <div
                  key={l.key}
                  ref={setEl(l.key)}
                  className="pointer-events-none absolute left-0 top-0 flex h-5 items-center justify-center"
                  style={{ width: labelWidth(l.label) }}
                >
                  <span className="rounded-full bg-zinc-950">
                    <span
                      className="block whitespace-nowrap rounded-full border px-1.5 text-[10.5px] font-medium leading-[17px] transition-opacity"
                      style={{
                        color: l.kind === 'other' ? '#b4b4bd' : LINK_COLOR[l.kind],
                        borderColor: `${LINK_COLOR[l.kind]}66`,
                        opacity: litLink(l) ? (l.quiet ? 0.7 : 1) : 0.2,
                      }}
                    >
                      {l.label}
                    </span>
                  </span>
                </div>
              ),
          )}

          {steady.map((n) => {
            const size = sizes.get(n.id)
            if (!size) return null
            const said = n.state === 'said'
            const color = said ? '#34d399' : memoryType(n.memory_type).color
            const on = !lit || lit.has(n.id)
            const isDot = size.detail === 'dot'
            const isPicked = picked === n.id
            const spec = isDot ? null : DETAIL[size.detail as Exclude<Detail, 'dot'>]
            const glow = isPicked || n.state === 'saved' || n.state === 'used'
            const tag = n.replaced ? 'replaced' : n.state ? TAG[n.state] : n.whose || null
            return (
              <div
                key={n.id}
                ref={setEl(n.id)}
                className="absolute left-0 top-0 select-none"
                style={{
                  width: size.w,
                  height: size.h,
                  zIndex: hover?.id === n.id || isPicked ? 3 : glow || said ? 2 : 1,
                  cursor: said ? 'default' : 'pointer',
                }}
                onPointerEnter={() => {
                  const box = boxesRef.current.get(n.id)
                  setHover({
                    id: n.id,
                    left: (box?.x ?? 0) > area.w / 2,
                    up: (box?.y ?? 0) > area.h / 2,
                  })
                }}
                onPointerLeave={() => setHover((h) => (h?.id === n.id ? null : h))}
                onPointerDown={(e) => {
                  if (e.pointerType !== 'mouse' || e.button !== 0) return
                  const box = boxesRef.current.get(n.id)
                  if (!box) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  dragRef.current = {
                    id: n.id,
                    dx: box.x - e.clientX,
                    dy: box.y - e.clientY,
                    x0: e.clientX,
                    y0: e.clientY,
                    moved: false,
                  }
                }}
                onPointerMove={(e) => {
                  const drag = dragRef.current
                  const box = boxesRef.current.get(n.id)
                  if (!drag || drag.id !== n.id || !box || !areaRef.current) return
                  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return
                  const start = !drag.moved
                  drag.moved = true
                  box.fixed = true
                  box.x = Math.min(Math.max(e.clientX + drag.dx, box.w / 2), areaRef.current.w - box.w / 2)
                  box.y = Math.min(Math.max(e.clientY + drag.dy, box.h / 2), areaRef.current.h - box.h / 2)
                  if (start) run()
                }}
                onPointerUp={() => {
                  const box = boxesRef.current.get(n.id)
                  if (box) box.fixed = false
                  // The click that follows still has to know it was a drag.
                  setTimeout(() => {
                    dragRef.current = null
                  })
                }}
                onPointerCancel={() => {
                  const box = boxesRef.current.get(n.id)
                  if (box) box.fixed = false
                  dragRef.current = null
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  if (!dragRef.current?.moved && !said) onPick(isPicked ? null : n.id)
                }}
              >
                {spec ? (
                  <div className="box-in h-full rounded-xl bg-zinc-950">
                    <div
                      className="h-full overflow-hidden rounded-xl border transition-[opacity,box-shadow,border-color] duration-300"
                      style={{
                        opacity: on ? 1 : 0.25,
                        padding: `${size.detail === 'chip' ? 5 : size.detail === 'card' ? 8 : 11}px ${spec.padX}px`,
                        background: `color-mix(in srgb, ${color} ${said ? 20 : hover?.id === n.id ? 15 : 9}%, #0b0b0e)`,
                        borderColor: glow || said ? color : `color-mix(in srgb, ${color} 38%, #18181b)`,
                        boxShadow: glow ? `0 0 0 1px ${color}, 0 0 28px -4px ${color}88` : undefined,
                      }}
                    >
                      {size.detail !== 'chip' && (
                        <div
                          className="flex items-center gap-1.5 whitespace-nowrap font-medium"
                          style={{ fontSize: size.detail === 'roomy' ? 11.5 : 10.5, height: 17, marginBottom: 2 }}
                        >
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
                          <span style={{ color }}>{said ? 'You said' : memoryType(n.memory_type).label}</span>
                          {tag && (
                            <span
                              className="ml-auto"
                              style={{ color: n.replaced ? '#fbbf24' : n.state ? '#6ee7b7' : '#8b8b95' }}
                            >
                              {tag}
                            </span>
                          )}
                        </div>
                      )}
                      <p
                        className={`font-medium [overflow-wrap:anywhere] ${n.replaced ? 'text-zinc-500 line-through decoration-amber-400/70' : 'text-zinc-100'}`}
                        style={{
                          fontSize: spec.font,
                          lineHeight: `${spec.line}px`,
                          display: '-webkit-box',
                          WebkitBoxOrient: 'vertical',
                          WebkitLineClamp: spec.lines,
                          overflow: 'hidden',
                        }}
                      >
                        {n.content}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <span className="box-in block h-full w-full rounded-full bg-zinc-950">
                      <span
                        className="block h-full w-full rounded-full border-[3px] border-zinc-950 transition-opacity"
                        style={{ background: color, opacity: on ? 1 : 0.25 }}
                      />
                    </span>
                    {hover?.id === n.id && (
                      <span
                        className="pointer-events-none absolute w-52 rounded-lg border bg-zinc-950 px-2.5 py-1.5 text-[12px] leading-snug text-zinc-100"
                        style={{
                          borderColor: color,
                          [hover.left ? 'right' : 'left']: 0,
                          [hover.up ? 'bottom' : 'top']: 22,
                        }}
                      >
                        {n.content}
                      </span>
                    )}
                  </>
                )}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
