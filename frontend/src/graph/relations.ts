import type { GraphEdgeT } from '../lib/api'

export type LinkKind = 'replaces' | 'disagrees' | 'recalled' | 'other'

export interface MapLink {
  key: string
  /** For a replacement, `a` is the newer memory and `b` the one it replaced. */
  a: string
  b: string
  kind: LinkKind
  label: string
  /** How sure the engine is, 0 to 1. */
  score: number
  /** Recalled, but the answer did not need it. */
  quiet?: boolean
}

/** The engine's own relation names, in a visitor's words: read from the first
 *  memory to the second, and the other way round. */
const WORDS: Record<string, { there: string; back: string; kind?: LinkKind }> = {
  supersedes: { there: 'replaces', back: 'replaced by', kind: 'replaces' },
  contradicts: { there: 'disagrees with', back: 'disagrees with', kind: 'disagrees' },
  related: { there: 'related', back: 'related' },
  supports: { there: 'supports', back: 'supported by' },
  caused: { there: 'led to', back: 'caused by' },
  before: { there: 'came before', back: 'came after' },
  derived: { there: 'comes from', back: 'led to' },
  partof: { there: 'part of', back: 'includes' },
}

const plain = (type: string) => type.replace(/_/g, ' ')

export function relationWords(link: MapLink, from: string): string {
  if (link.kind === 'recalled') return 'recalled for your message'
  const type = link.key.split('|')[2]
  const words = WORDS[type]
  if (!words) return plain(type)
  return link.a === from ? words.there : words.back
}

/** One link per pair: what replaced what says more than that the two are
 *  related, and a relation written in both directions is still one. */
export function toLinks(edges: GraphEdgeT[]): MapLink[] {
  const rank = (type: string) =>
    type === 'supersedes' ? 3 : type === 'contradicts' ? 2 : type === 'related' ? 0 : 1
  const best = new Map<string, GraphEdgeT>()
  for (const e of edges) {
    if (e.source === e.target) continue
    const pair = e.source < e.target ? `${e.source}~${e.target}` : `${e.target}~${e.source}`
    const known = best.get(pair)
    if (!known || rank(e.type) > rank(known.type)) best.set(pair, e)
  }
  return [...best.values()].map((e) => ({
    key: `${e.source}|${e.target}|${e.type}`,
    a: e.source,
    b: e.target,
    kind: WORDS[e.type]?.kind ?? 'other',
    label: WORDS[e.type]?.there ?? plain(e.type),
    score: e.weight,
  }))
}
