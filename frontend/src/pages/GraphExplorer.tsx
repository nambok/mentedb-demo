import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { ArrowLeft, CornerDownLeft, ExternalLink, X } from 'lucide-react'
import { earlyGraph, explore, whoseIs, type ExploreResponse, type GraphNodeT } from '../lib/api'
import { memoryType } from '../data/memoryTypes'
import { PAIRS, QUESTIONS } from '../data/graphSuggestions'
import { SHARED_SESSION, VISIT_KEY } from '../data/graphSession'
import GraphMap, { type MapNode } from '../graph/GraphMap'
import GraphPanel, { type Turn } from '../graph/GraphPanel'
import { toLinks, type MapLink } from '../graph/relations'

// ---------------------------------------------------------------------------
// Graph Explorer: one SHARED graph of memories. Anyone's text runs through the
// real engine. The answer and what was recalled come first; what the message
// adds or replaces is stored behind the answer, so the page looks again until
// it lands. Other visitors' memories arrive through the same quiet look.
// ---------------------------------------------------------------------------

// Every look counts against the visitor's hourly limit, so not too often.
const LOOK_AGAIN_MS = 15_000

// When to look for what a message added, in ms after the look before. A question
// seldom adds anything.
const LOOKS = [900, 1200, 1500, 2000, 2000]
const LOOKS_AFTER_QUESTION = [2000, 4000]

const messageOf = (e: unknown) =>
  e instanceof Error && e.message ? e.message : 'The memory service did not answer. Please try again.'
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The same visitor after a reload: what they told the graph stays theirs. */
function thisVisit(): string {
  const key = VISIT_KEY
  try {
    const known = sessionStorage.getItem(key)
    if (known) return known
    const id: string = crypto.randomUUID()
    sessionStorage.setItem(key, id)
    return id
  } catch {
    return crypto.randomUUID()
  }
}

type Graph = Pick<ExploreResponse, 'nodes' | 'edges'>

function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <line x1="16" y1="6" x2="8" y2="22" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
      <line x1="16" y1="6" x2="24" y2="22" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
      <line x1="8" y1="22" x2="24" y2="22" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="6" r="3.5" fill="#34d399" />
      <circle cx="8" cy="22" r="3.5" fill="#34d399" />
      <circle cx="24" cy="22" r="3.5" fill="#34d399" />
      <circle cx="16" cy="6" r="1.5" fill="#0a0a0a" />
      <circle cx="8" cy="22" r="1.5" fill="#0a0a0a" />
      <circle cx="24" cy="22" r="1.5" fill="#0a0a0a" />
    </svg>
  )
}

/** Boxes to come, while the graph is read. */
function Waiting() {
  const ghosts = [
    [8, 8], [40, 4], [70, 12], [14, 38], [78, 44], [6, 68], [36, 72], [64, 70],
  ]
  return (
    <div className="absolute inset-0 overflow-hidden">
      {ghosts.map(([x, y], i) => (
        <div
          key={i}
          aria-hidden
          className="map-wait absolute h-[72px] w-[40%] rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 sm:w-[19%]"
          style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.12}s` }}
        >
          <div className="h-2 w-1/3 rounded bg-zinc-700" />
          <div className="mt-3 h-2 w-5/6 rounded bg-zinc-800" />
          <div className="mt-2 h-2 w-3/5 rounded bg-zinc-800" />
        </div>
      ))}
      <p className="absolute inset-x-0 top-1/2 text-center">
        <span className="rounded-full border border-zinc-800 bg-zinc-950 px-4 py-2 text-sm text-zinc-200">
          Reading the shared graph
        </span>
      </p>
    </div>
  )
}

export default function GraphExplorer() {
  const still = !!useReducedMotion()
  const [graph, setGraph] = useState<Graph | null>(null)
  const [turn, setTurn] = useState<Turn | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [arrivals, setArrivals] = useState(0)
  const [answerOpen, setAnswerOpen] = useState(true)
  const [said, setSaid] = useState<string[]>([])
  const [start] = useState(() => Math.floor(Math.random() * PAIRS.length))
  const [now, setNow] = useState(() => Date.now())
  const [conversationId] = useState<string>(thisVisit)
  const currentRef = useRef(0)
  const quietRef = useRef(true)
  const knownRef = useRef(new Set<string>())

  /** Takes over what the engine holds now. Returns the memories that are new. */
  const take = useCallback((res: ExploreResponse): GraphNodeT[] => {
    const fresh = res.nodes.filter((n) => !knownRef.current.has(n.id))
    for (const n of fresh) knownRef.current.add(n.id)
    setNow(Date.now())
    setGraph((was) => {
      if (!was) return { nodes: res.nodes, edges: res.edges }
      const ids = new Set(res.nodes.map((n) => n.id))
      // Memories recalled from outside this space (no date) are in no list; and
      // a list that failed says nothing about what is gone.
      const kept = was.nodes.filter((n) => !ids.has(n.id) && (!res.listed || n.created_at === 0))
      const next = {
        nodes: [...res.nodes, ...kept],
        edges: res.listed ? res.edges : [...was.edges, ...res.edges],
      }
      // The same graph again must not make the map move.
      const look = (g: Graph) =>
        g.nodes.map((n) => n.id).sort().join() + g.edges.map((e) => `${e.source}${e.target}${e.type}`).sort().join()
      return look(was) === look(next) ? was : next
    })
    return fresh
  }, [])

  const load = useCallback(async () => {
    try {
      take((await earlyGraph()) ?? (await explore(SHARED_SESSION, '', 0, conversationId)))
      setError(null)
    } catch (e) {
      setError(messageOf(e))
    }
  }, [take, conversationId])

  useEffect(() => {
    // The state is set when the answer arrives, not in the effect itself.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  // What other people tell the demo shows up while you watch.
  const loaded = graph !== null
  useEffect(() => {
    if (!loaded) return
    const id = setInterval(async () => {
      if (!quietRef.current || document.hidden) return
      try {
        const fresh = take(await explore(SHARED_SESSION, '', 0, conversationId))
        if (fresh.length > 0) {
          setArrivals(fresh.length)
          setTimeout(() => setArrivals(0), 6000)
        }
      } catch {
        // The next look may work.
      }
    }, LOOK_AGAIN_MS)
    return () => clearInterval(id)
  }, [loaded, take, conversationId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicked(null)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // Leaving the page ends the look for what was saved.
      currentRef.current = -1
    }
  }, [])

  /** On the map a click beside everything first lets go of a memory, then of the question. */
  const pick = (id: string | null) => {
    if (!id && !picked) setTurn((t) => (t?.answered && !t.open ? { ...t, onMap: false } : t))
    setPicked(id)
  }

  async function submit(raw: string) {
    const text = raw.trim()
    if (!text || busy) return
    const current = ++currentRef.current
    const known = new Set(knownRef.current)
    const update = (change: (t: Turn) => Turn) =>
      setTurn((t) => (t?.id === `said-${current}` ? change(t) : t))
    quietRef.current = false
    setBusy(true)
    setError(null)
    setPicked(null)
    setInput('')
    setAnswerOpen(true)
    setTurn({
      id: `said-${current}`,
      text,
      answer: null,
      recalled: [],
      saved: [],
      replaced: [],
      open: true,
      answered: false,
      question: false,
      onMap: true,
    })

    // A memory counts as saved from this message when it is new and the engine
    // did not put it down to somebody else's conversation.
    const settle = (res: ExploreResponse) => {
      take(res)
      const saved = res.nodes.filter((n) => !known.has(n.id) && n.created_at > 0 && !n.example && n.yours !== false)
      const savedIds = new Set(saved.map((n) => n.id))
      const byId = new Map(res.nodes.map((n) => [n.id, n]))
      const replaced = toLinks(res.edges)
        .filter((l) => l.kind === 'replaces' && savedIds.has(l.a) && !savedIds.has(l.b))
        .map((l) => ({ before: byId.get(l.b)?.content ?? '', now: byId.get(l.a)?.content ?? '' }))
      if (saved.length > 0) update((t) => ({ ...t, saved: [...savedIds], replaced }))
      return saved.length
    }

    let res: ExploreResponse
    try {
      res = await explore(SHARED_SESSION, text, current, conversationId)
      if (currentRef.current !== current) return
      const inList = new Set(res.nodes.map((n) => n.id))
      setSaid((all) => [...all, text])
      update((t) => ({
        ...t,
        answered: true,
        question: !!res.question,
        answer: res.response ?? null,
        recalled: res.recalled.map((r) => ({
          id: r.id && inList.has(r.id) ? r.id : null,
          content: r.content,
          memory_type: r.memory_type ?? 'semantic',
          used: r.used,
        })),
      }))
      settle(res)
    } catch (e) {
      if (currentRef.current === current) {
        setError(messageOf(e))
        setTurn(null)
        setInput(text)
        quietRef.current = true
      }
      return
    } finally {
      setBusy(false)
    }

    // Facts are read out of the message behind the answer. Once they land, look
    // once more: their links are written a moment later.
    let landed = 0
    for (const ms of res.question ? LOOKS_AFTER_QUESTION : LOOKS) {
      if (landed >= 2) break
      await delay(ms)
      if (currentRef.current !== current) return
      try {
        if (settle(await explore(SHARED_SESSION, '', 0, conversationId)) > 0) landed++
      } catch {
        // The next look may work.
      }
      if (currentRef.current !== current) return
    }
    // What was told is on the map as a memory now. A question stays, with its lines
    // to what it brought back, until somebody clicks beside it.
    update((t) => ({ ...t, open: false, onMap: t.onMap && t.question && t.saved.length === 0 }))
    quietRef.current = true
  }

  const nodes = useMemo(() => graph?.nodes ?? [], [graph])
  const links = useMemo(() => {
    const ids = new Set(nodes.map((n) => n.id))
    return toLinks(graph?.edges ?? []).filter((l) => ids.has(l.a) && ids.has(l.b))
  }, [graph, nodes])

  const mapLinks = useMemo<MapLink[]>(() => {
    if (!turn?.onMap) return links
    return [
      ...links,
      ...turn.recalled.flatMap((r) =>
        r.id
          ? [
              {
                key: `${turn.id}|${r.id}|recalled`,
                a: turn.id,
                b: r.id,
                kind: 'recalled' as const,
                label: r.used ? 'used' : 'recalled',
                score: 0,
                quiet: r.used === false,
              },
            ]
          : [],
      ),
    ]
  }, [links, turn])

  const mapNodes = useMemo<MapNode[]>(() => {
    const state = new Map<string, MapNode['state']>()
    // Without word from the model, all that was recalled counts alike.
    for (const r of turn?.recalled ?? []) if (r.id) state.set(r.id, r.used ? 'used' : 'recalled')
    for (const id of turn?.saved ?? []) state.set(id, 'saved')
    const replaced = new Set(links.filter((l) => l.kind === 'replaces').map((l) => l.b))
    const degree = new Map<string, number>()
    for (const l of links) for (const id of [l.a, l.b]) degree.set(id, (degree.get(id) ?? 0) + 1)
    const all: MapNode[] = nodes.map((n) => ({
      id: n.id,
      content: n.content,
      memory_type: n.memory_type,
      state: state.get(n.id) ?? null,
      replaced: replaced.has(n.id),
      whose: whoseIs(n),
    }))
    const created = new Map(nodes.map((n) => [n.id, n.created_at]))
    const weight = (n: MapNode) => (n.state === 'recalled' ? 100 : n.state ? 200 : 0) + (degree.get(n.id) ?? 0)
    all.sort((a, b) => weight(b) - weight(a) || (created.get(b.id) ?? 0) - (created.get(a.id) ?? 0))
    if (turn?.onMap) {
      all.unshift({ id: turn.id, content: turn.text, memory_type: 'said', state: 'said', replaced: false, whose: '' })
    }
    return all
  }, [nodes, links, turn])

  const lit = useMemo(() => {
    if (picked) {
      const set = new Set([picked])
      for (const l of links) if (l.a === picked || l.b === picked) set.add(l.a).add(l.b)
      return set
    }
    if (turn?.onMap && (turn.recalled.some((r) => r.id) || turn.saved.length)) {
      const set = new Set([turn.id, ...turn.recalled.flatMap((r) => (r.id ? [r.id] : [])), ...turn.saved])
      for (const l of links) if (l.kind === 'replaces' && turn.saved.includes(l.a)) set.add(l.b)
      return set
    }
    return null
  }, [picked, links, turn])

  // First the question about what was just said, then more to say and to ask.
  const suggestions = useMemo(() => {
    const pairs = [...PAIRS.slice(start), ...PAIRS.slice(0, start)]
    // Its question comes up once the fact is in, or it could not be answered.
    const saving = turn?.open ? turn.text : null
    const open = pairs.filter((p) => p.tell !== saving && said.includes(p.tell) && !said.includes(p.ask)).map((p) => p.ask)
    const tell = pairs.filter((p) => !said.includes(p.tell)).map((p) => p.tell)
    const ask = QUESTIONS.filter((q) => !said.includes(q))
    return [...open.slice(-1), ...tell.slice(0, 2), ...ask.slice(0, 2)]
  }, [said, start, turn])

  const types = useMemo(() => {
    const count = new Map<string, number>()
    for (const n of nodes) count.set(n.memory_type, (count.get(n.memory_type) ?? 0) + 1)
    return [...count].sort((a, b) => b[1] - a[1])
  }, [nodes])

  const pickedNode = nodes.find((n) => n.id === picked) ?? null
  const examples = nodes.filter((n) => n.example).length
  const spoken = !turn
    ? ''
    : !turn.answered
      ? 'Looking through its memories'
      : [
          turn.answer,
          `${turn.recalled.length} recalled.`,
          turn.open ? '' : `${turn.saved.length} saved, ${turn.replaced.length} replaced.`,
        ].join(' ')

  return (
    <div className="flex min-h-dvh flex-col bg-zinc-950 text-zinc-100 md:h-dvh md:overflow-hidden">
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-zinc-900 px-4 py-3 md:px-6">
        <div className="flex items-center gap-5">
          <Link to="/" className="flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-zinc-100">
            <ArrowLeft size={15} aria-hidden /> Demos
          </Link>
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Logo size={18} /> Graph Explorer
          </span>
        </div>
        <a
          href="https://github.com/nambok/mentedb"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[13px] text-zinc-400 transition-colors hover:text-emerald-400"
        >
          Engine <ExternalLink size={12} className="inline" aria-hidden />
        </a>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <main className="flex min-w-0 flex-col md:min-h-0 md:flex-1">
          <div className="flex shrink-0 flex-col gap-3 px-4 pt-5 md:px-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">What people told this demo</h1>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-zinc-400">
                Every box is one memory, every line a relation MenteDB found. All visitors share this graph, so write
                nothing private. Memories stay about 3 hours.
              </p>
            </div>
            {types.length > 0 && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-zinc-300" aria-label="Kinds of memory">
                {types.map(([type, count]) => (
                  <li key={type} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: memoryType(type).color }} aria-hidden />
                    {memoryType(type).label} <span className="text-zinc-400">{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="relative mt-3 min-h-[380px] shrink-0 overflow-hidden px-3 md:min-h-0 md:flex-1 md:shrink md:px-5">
            <div className="bg-dotgrid pointer-events-none absolute inset-0 opacity-60" aria-hidden />
            {graph ? (
              <GraphMap nodes={mapNodes} links={mapLinks} picked={picked} lit={lit} still={still} onPick={pick} />
            ) : (
              !error && <Waiting />
            )}
            {graph && nodes.length === 0 && !turn && (
              <p className="absolute inset-x-6 top-1/3 text-center text-zinc-300">
                Nothing in here yet. Tell it the first thing below.
              </p>
            )}
            {!graph && error && (
              <div role="alert" className="absolute inset-x-6 top-1/3 text-center">
                <p className="text-zinc-200">{error}</p>
                <button
                  onClick={() => {
                    setError(null)
                    void load()
                  }}
                  className="mt-4 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-emerald-400"
                >
                  Try again
                </button>
              </div>
            )}
            <AnimatePresence>
              {arrivals > 0 && (
                <motion.p
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="pointer-events-none absolute inset-x-0 top-2 z-10 text-center text-[13px]"
                >
                  <span className="rounded-full border border-emerald-500/40 bg-zinc-950 px-3 py-1.5 text-emerald-300">
                    {arrivals === 1 ? 'A new memory just arrived' : `${arrivals} new memories just arrived`}
                  </span>
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          {examples > 0 && (
            <p className="shrink-0 px-4 pt-2 text-xs text-zinc-400 md:px-6">
              {examples === nodes.length
                ? 'So far these are all examples that we put in, so the graph never starts empty.'
                : 'We put in the ones marked "example", so the graph never starts empty.'}
            </p>
          )}

          <div className="order-last hidden shrink-0 px-6 pb-5 pt-3 md:block">{dock()}</div>
        </main>

        <aside
          aria-label="Memories as a list"
          className="flex flex-col gap-6 px-4 py-6 md:w-[340px] md:shrink-0 md:overflow-y-auto md:border-l md:border-zinc-900 md:px-5 md:py-5 xl:w-[380px]"
        >
          <GraphPanel nodes={nodes} links={links} turn={turn} picked={pickedNode} now={now} onPick={setPicked} />
        </aside>
      </div>

      <div className="sticky bottom-0 z-20 border-t border-zinc-800 bg-zinc-950 px-4 pb-4 pt-3 md:hidden">
        {turn && answerOpen && (
          <div className="mb-3 flex items-start gap-3">
            <p className={`flex-1 text-sm leading-relaxed ${turn.answered ? 'text-zinc-100' : 'map-wait text-emerald-300'}`}>
              {turn.answered ? (turn.answer ?? 'No answer came through this time.') : 'Looking through its memories'}
            </p>
            <button
              onClick={() => setAnswerOpen(false)}
              aria-label="Hide the answer"
              className="-m-1.5 p-1.5 text-zinc-400"
            >
              <X size={16} />
            </button>
          </div>
        )}
        {dock()}
      </div>
      <p className="sr-only" role="status">
        {spoken}
      </p>
    </div>
  )

  function dock() {
    return (
      <>
        {graph && error && (
          <p role="alert" className="mb-2 text-sm text-red-300">
            {error}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit(input)
          }}
          className="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 py-1.5 pl-4 pr-1.5 transition-colors focus-within:border-emerald-500/70"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={600}
            aria-label="Tell the graph something, or ask it"
            placeholder="Tell it something, or ask"
            className="min-w-0 flex-1 bg-transparent py-1.5 text-base text-zinc-100 placeholder-zinc-400 outline-none! md:text-[15px]"
          />
          <button
            type="submit"
            disabled={!input.trim() || busy || !graph}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-30"
            aria-label="Send"
          >
            <CornerDownLeft size={16} />
          </button>
        </form>
        <div className="-mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          {suggestions.map((s) => (
            <button
              key={s}
              onClick={() => void submit(s)}
              disabled={busy || !graph}
              className="shrink-0 rounded-full border border-zinc-800 px-3 py-1.5 text-[13px] text-zinc-300 transition-colors hover:border-zinc-600 hover:text-zinc-50 disabled:opacity-40"
            >
              {s}
            </button>
          ))}
        </div>
      </>
    )
  }
}
