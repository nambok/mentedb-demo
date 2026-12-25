// Places the memories on the map: boxes that never cover each other, linked ones
// close together, spread over the whole area. Positions are centres in pixels.

export interface Box {
  id: string
  x: number
  y: number
  w: number
  h: number
  /** Held where it is, for example under the pointer. */
  fixed?: boolean
}

/** The words on a link. They take part in the layout so no box hides them. */
export interface LinkLabel extends Box {
  a: string
  b: string
}

export interface Area {
  w: number
  h: number
}

const GAP = 14
/** Boxes are wider than tall, so sideways room counts for less. */
const FLAT = 1.7

function separate(a: Box, b: Box, gapX: number, gapY: number, shareA: number) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const ox = (a.w + b.w) / 2 + gapX - Math.abs(dx)
  const oy = (a.h + b.h) / 2 + gapY - Math.abs(dy)
  if (ox <= 0 || oy <= 0) return
  const moveA = a.fixed ? 0 : b.fixed ? 1 : shareA
  const moveB = b.fixed ? 0 : 1 - moveA
  if (ox < oy) {
    const s = dx < 0 ? -1 : 1
    a.x -= s * ox * moveA
    b.x += s * ox * moveB
  } else {
    const s = dy < 0 ? -1 : 1
    a.y -= s * oy * moveA
    b.y += s * oy * moveB
  }
}

function keepInside(b: Box, area: Area) {
  if (b.fixed) return
  const mx = b.w / 2 + 6
  const my = b.h / 2 + 6
  b.x = Math.min(Math.max(b.x, mx), Math.max(mx, area.w - mx))
  b.y = Math.min(Math.max(b.y, my), Math.max(my, area.h - my))
}

/** Moves the boxes in place. `heat` is how far they may travel per step at the
 *  start: high for a first layout, low when a map people already know changes. */
export function arrange(boxes: Box[], labels: LinkLabel[], area: Area, steps: number, heat: number) {
  if (boxes.length === 0) return
  const byId = new Map(boxes.map((b) => [b.id, b]))
  const links = labels
    .map((l) => ({ l, a: byId.get(l.a), b: byId.get(l.b) }))
    .filter((x): x is { l: LinkLabel; a: Box; b: Box } => !!x.a && !!x.b)
  const ideal = Math.sqrt((area.w * area.h) / FLAT / boxes.length)
  // Neighbours push each other away; from two places off nothing is felt, so the
  // boxes spread evenly and do not gather along the walls.
  const shove = (d: number) => (d >= 2 * ideal ? 0 : (ideal / Math.max(d, 8)) ** 2 - 0.25)
  const fx = new Float64Array(boxes.length)
  const fy = new Float64Array(boxes.length)
  const index = new Map(boxes.map((b, i) => [b.id, i]))

  for (let step = 0; step < steps; step++) {
    const reach = heat * (1 - step / steps)
    fx.fill(0)
    fy.fill(0)
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const dx = (boxes[i].x - boxes[j].x) / FLAT || (i % 2 ? 0.1 : -0.1)
        const dy = boxes[i].y - boxes[j].y || 0.1
        const push = shove(Math.hypot(dx, dy))
        fx[i] += dx * push
        fy[i] += dy * push
        fx[j] -= dx * push
        fy[j] -= dy * push
      }
    }
    for (const { a, b } of links) {
      const i = index.get(a.id)!
      const j = index.get(b.id)!
      const dx = (b.x - a.x) / FLAT
      const dy = b.y - a.y
      const pull = Math.min(Math.hypot(dx, dy) / ideal, 3) * 0.6
      fx[i] += dx * pull
      fy[i] += dy * pull
      fx[j] -= dx * pull
      fy[j] -= dy * pull
    }
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]
      if (b.fixed) continue
      // A wall pushes like a neighbour standing just as far behind it.
      const left = (2 * b.x) / FLAT
      const right = (2 * (area.w - b.x)) / FLAT
      fx[i] += left * shove(left) - right * shove(right)
      fy[i] += 2 * b.y * shove(2 * b.y) - 2 * (area.h - b.y) * shove(2 * (area.h - b.y))
      const len = Math.hypot(fx[i], fy[i]) || 1
      const go = Math.min(len * 0.05, reach)
      b.x += (fx[i] / len) * go * FLAT
      b.y += (fy[i] / len) * go
    }
    // The last steps only make room, so nothing is left covered.
    const rounds = step > steps - 25 ? 12 : 1
    for (let r = 0; r < rounds; r++) {
      for (const { l, a, b } of links) {
        const wantX = (a.x + b.x) / 2
        const wantY = (a.y + b.y) / 2
        l.x += (wantX - l.x) * (r ? 0 : 0.5)
        l.y += (wantY - l.y) * (r ? 0 : 0.5)
      }
      for (let i = 0; i < links.length; i++) {
        const l = links[i].l
        if (l.w === 0) continue
        for (const b of boxes) {
          // Its own two boxes leave the line and its tip in sight.
          const own = b === links[i].a || b === links[i].b
          separate(l, b, own ? 14 : 4, own ? 13 : 4, 0.6)
        }
        for (let j = i + 1; j < links.length; j++) {
          if (links[j].l.w > 0) separate(l, links[j].l, 4, 4, 0.5)
        }
        keepInside(l, area)
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) separate(boxes[i], boxes[j], GAP, GAP, 0.5)
      }
      for (const b of boxes) keepInside(b, area)
    }
  }
}

export type Detail = 'roomy' | 'card' | 'chip' | 'dot'

interface DetailSpec {
  w: number
  font: number
  line: number
  lines: number
  padX: number
  /** Everything in the box that is not text. */
  extra: number
}

export const DETAIL: Record<Exclude<Detail, 'dot'>, DetailSpec> = {
  roomy: { w: 236, font: 14, line: 20, lines: 4, padX: 14, extra: 45 },
  card: { w: 188, font: 12.5, line: 17, lines: 4, padX: 11, extra: 36 },
  chip: { w: 156, font: 11.5, line: 15, lines: 2, padX: 9, extra: 13 },
}
export const DOT = 16
/** How much of the area boxes may take before they get smaller. */
const FILL = 0.6

let pen: CanvasRenderingContext2D | null = null
function textWidth(text: string, font: number): number {
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return text.length * font * 0.55
  pen.font = `500 ${font}px Inter, system-ui, sans-serif`
  return pen.measureText(text).width
}

export const isNarrow = (width: number) => width < 640

export function boxSize(text: string, detail: Detail, area: { w: number }): { w: number; h: number } {
  if (detail === 'dot') return { w: DOT, h: DOT }
  const s = DETAIL[detail]
  // Two columns on a phone, whatever its width.
  const width = isNarrow(area.w) ? Math.min(s.w, Math.floor((area.w - 12 - GAP) / 2)) : s.w
  const room = width - s.padX * 2 - 3
  const space = textWidth(' ', s.font)
  let lines = 1
  let used = 0
  for (const word of text.split(/\s+/)) {
    const w = textWidth(word, s.font)
    if (used > 0 && used + space + w > room) {
      lines++
      used = 0
    }
    used += (used > 0 ? space : 0) + w
    while (used > room) {
      lines++
      used -= room
    }
  }
  return { w: width, h: Math.min(lines, s.lines) * s.line + s.extra }
}

const phoneDetail = (count: number): Detail => (count > 30 ? 'chip' : 'card')

/** The largest boxes that still leave room to breathe. When even the smallest do
 *  not fit, the first ones in `texts` keep their words and the rest become dots. */
export function chooseDetail(texts: string[], area: Area): Detail[] {
  if (isNarrow(area.w)) return texts.map(() => phoneDetail(texts.length))
  const room = area.w * area.h * FILL
  const sizeOf = (t: string, d: Detail) => {
    const s = boxSize(t, d, area)
    return (s.w + GAP) * (s.h + GAP)
  }
  for (const d of ['roomy', 'card', 'chip'] as const) {
    if (d === 'roomy' && area.w < 700) continue
    if (texts.reduce((sum, t) => sum + sizeOf(t, d), 0) <= room * (d === 'roomy' ? 0.85 : 1)) {
      return texts.map(() => d)
    }
  }
  let left = room * 0.85 - texts.length * (DOT + GAP) ** 2
  return texts.map((t) => {
    left -= sizeOf(t, 'chip')
    return left > 0 ? 'chip' : 'dot'
  })
}

/** On a phone: two columns, linked memories under each other, as tall as it
 *  takes. The page scrolls. Only links between neighbours are drawn, a line
 *  running behind other boxes would say something false; `joined` names them. */
export function stack(
  ids: string[],
  sizes: Map<string, { w: number; h: number }>,
  links: Array<{ key: string; a: string; b: string }>,
  width: number,
): { at: Map<string, { x: number; y: number }>; h: number; joined: Set<string> } {
  const at = new Map<string, { x: number; y: number }>()
  const joined = new Set<string>()
  const taken = new Set<string>()
  const bottom = [8, 8]
  /** The next free memory linked to this one, if any. */
  const follow = (id: string): string | null => {
    for (const l of links) {
      const other = l.a === id ? l.b : l.b === id ? l.a : null
      if (other && sizes.has(other) && !taken.has(other)) {
        taken.add(other)
        joined.add(l.key)
        return other
      }
    }
    return null
  }
  for (const id of ids) {
    if (taken.has(id) || !sizes.has(id)) continue
    taken.add(id)
    const chain = [id]
    while (chain.length < 6) {
      const below = follow(chain[chain.length - 1])
      if (below) chain.push(below)
      const above = follow(chain[0])
      if (above) chain.unshift(above)
      if (!below && !above) break
    }
    const col = bottom[0] <= bottom[1] ? 0 : 1
    chain.forEach((link, i) => {
      const size = sizes.get(link)!
      at.set(link, { x: col ? width - 6 - size.w / 2 : 6 + size.w / 2, y: bottom[col] + size.h / 2 })
      bottom[col] += size.h + (i < chain.length - 1 ? 46 : GAP + 2)
    })
  }
  return { at, h: Math.max(bottom[0], bottom[1], 380), joined }
}
