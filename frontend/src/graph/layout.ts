import type { MapLink } from './relations'

/** Memories that hang together, on a grid: linked ones are neighbours, and what
 *  replaced what reads from left to right. */
export interface Group {
  ids: string[]
  links: MapLink[]
  at: Map<string, { col: number; row: number }>
  cols: number
  rows: number
}

/** The memories of a group in the order they are placed, each with the one it
 *  is placed beside. A chain of replacements comes first, the oldest in front. */
function walk(ids: string[], links: MapLink[]): Array<{ id: string; beside?: string; after?: boolean }> {
  const replaced = links.filter((l) => l.kind === 'replaces')
  const degree = (id: string) => links.filter((l) => l.a === id || l.b === id).length
  const oldest = ids.find((id) => replaced.some((l) => l.b === id) && !replaced.some((l) => l.a === id))
  const first = oldest ?? [...ids].sort((x, y) => degree(y) - degree(x))[0]
  const order: Array<{ id: string; beside?: string; after?: boolean }> = [{ id: first }]
  const seen = new Set([first])
  const add = (id: string, beside: string, after: boolean) => {
    if (seen.has(id)) return false
    seen.add(id)
    order.push({ id, beside, after })
    return true
  }
  for (let at: string | undefined = first; at; ) {
    const from: string = at
    at = replaced.find((l) => l.b === from && add(l.a, from, true))?.a
  }
  for (let i = 0; i < order.length; i++) {
    const { id } = order[i]
    for (const l of links) if (l.a === id || l.b === id) add(l.a === id ? l.b : l.a, id, l.kind === 'replaces')
  }
  return order
}

function place(ids: string[], links: MapLink[], most: number): Group {
  const at: Group['at'] = new Map()
  const taken = new Set<string>()
  let bottom = 0
  for (const { id, beside, after } of walk(ids, links)) {
    const near = beside ? at.get(beside)! : { col: 0, row: 0 }
    let spot = near
    let cost = Infinity
    for (let row = 0; row <= ids.length; row++) {
      for (let col = 0; col < most; col++) {
        if (taken.has(`${col},${row}`)) continue
        const [dc, dr] = [col - near.col, row - near.row]
        // As near as it goes. A replacement reads to the right, the rest fills a
        // row before it starts another.
        const c = Math.abs(dc) + Math.abs(dr) + (dc < 0 ? 0.1 : 0) + (dr < 0 ? 0.4 : 0) + (after && dc < 1 ? 0.5 : 0) + (row > bottom ? 0.2 : 0)
        if (c < cost) [spot, cost] = [{ col, row }, c]
      }
    }
    at.set(id, spot)
    bottom = Math.max(bottom, spot.row)
    taken.add(`${spot.col},${spot.row}`)
  }
  const cells = [...at.values()]
  return {
    ids,
    links,
    at,
    cols: Math.max(...cells.map((c) => c.col)) + 1,
    rows: Math.max(...cells.map((c) => c.row)) + 1,
  }
}

/** Splits the graph into what hangs together and what stands alone. Groups with a
 *  replacement come first, then the larger ones. */
export function groupsOf(ids: string[], links: MapLink[], most: number): { groups: Group[]; alone: string[] } {
  const parent = new Map(ids.map((id) => [id, id]))
  const root = (id: string): string => (parent.get(id) === id ? id : root(parent.get(id)!))
  for (const l of links) parent.set(root(l.a), root(l.b))
  const members = new Map<string, string[]>()
  for (const id of ids) members.set(root(id), [...(members.get(root(id)) ?? []), id])
  const groups: Group[] = []
  const alone: string[] = []
  for (const group of members.values()) {
    if (group.length === 1) alone.push(group[0])
    else {
      const inside = new Set(group)
      const mine = links.filter((l) => inside.has(l.a))
      groups.push(place(group, mine, Math.max(1, Math.min(most, Math.ceil(Math.sqrt(group.length)) + 1))))
    }
  }
  const weight = (g: Group) => (g.links.some((l) => l.kind === 'replaces') ? 100 : 0) + g.ids.length
  return { groups: groups.sort((x, y) => weight(y) - weight(x)), alone }
}

/** A line between two neighbours crosses nothing. Any other might run behind a
 *  memory and seem to belong to it, so it is only drawn when it was asked for. */
export function areNeighbours(group: Group, link: MapLink): boolean {
  const [a, b] = [group.at.get(link.a)!, group.at.get(link.b)!]
  return Math.abs(a.col - b.col) <= 1 && Math.abs(a.row - b.row) <= 1
}
