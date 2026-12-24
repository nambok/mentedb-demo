import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CARD, Change, FIELD, Failed, PRIMARY, Page, Suggestion } from '../components/ui'
import MemoryList, { type ListedMemory } from '../components/MemoryList'
import { PAIRS, QUESTIONS } from '../data/graphSuggestions'
import GraphMap, { type MapNode } from '../graph/GraphMap'
import PickedMemory from '../graph/PickedMemory'
import { toLinks } from '../graph/relations'
import { explore, type ExploreResponse, type GraphNodeT } from '../lib/api'

// One graph for all visitors. Anyone's text runs through the real engine. The
// answer and what was recalled come first; what the message adds or replaces is
// stored behind the answer, so the page looks again until it lands. What other
// visitors say arrives through the same quiet look.

// Everyone shares this space; a cleanup removes memories after 3 hours.
const SHARED_SESSION = 'graph-shared-v2'
// Every look counts against the visitor's hourly limit, so not too often.
const LOOK_AGAIN_MS = 15_000

const messageOf = (e: unknown) =>
  e instanceof Error && e.message ? e.message : 'The memory service did not answer. Please try again.'
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The same visitor after a reload: what they told the graph stays theirs. */
function thisVisit(): string {
  const key = 'graph-visit'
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

const whoseIs = (n: GraphNodeT) => (n.example ? 'example' : n.yours ? 'yours' : n.yours === false ? 'from a visitor' : '')

type Graph = Pick<ExploreResponse, 'nodes' | 'edges'>

interface Turn {
  id: number
  text: string
  answer: string | null
  recalled: ExploreResponse['recalled']
  saved: string[]
  replaced: Array<{ before: string; now: string }>
  answered: boolean
  /** Still waiting for what the engine saves behind its answer. */
  open: boolean
}

function TurnCard({ turn, nodes }: { turn: Turn; nodes: GraphNodeT[] }) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const listed = (r: ExploreResponse['recalled'][number]): ListedMemory => {
    const node = r.id ? byId.get(r.id) : undefined
    return { id: r.id, content: r.content, type: r.memory_type ?? 'semantic', note: node && whoseIs(node) }
  }
  // The model says which memories its answer rests on. When it did not, all of
  // them are listed alike.
  const told = turn.recalled.some((r) => r.used !== null)
  const used = turn.recalled.filter((r) => r.used)
  const rest = turn.recalled.filter((r) => !r.used)
  const saved = turn.saved.flatMap((id) => byId.get(id) ?? [])
  return (
    <section aria-label="Your message" className={`${CARD} mt-6`}>
      <p className="text-zinc-400">{turn.text}</p>
      <p role="status" className={`mt-1 text-xl font-semibold ${turn.answered ? 'text-zinc-50' : 'text-zinc-400 motion-safe:animate-pulse'}`}>
        {turn.answered ? (turn.answer ?? 'No answer came through this time. What was recalled and saved is below.') : 'Looking through its memories'}
      </p>
      {turn.answered && (
        <div className="mt-5 grid gap-x-8 gap-y-6 border-t border-zinc-800 pt-5 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold">
              {turn.recalled.length === 0 ? 'Recalled' : told ? 'Memories the answer used' : `Recalled ${turn.recalled.length}`}
            </h3>
            {turn.recalled.length === 0 ? (
              <p className="text-sm text-zinc-400">Nothing it knew fitted this message.</p>
            ) : !told ? (
              <MemoryList items={rest.map(listed)} />
            ) : (
              <>
                {used.length > 0 ? <MemoryList items={used.map(listed)} /> : <p className="text-sm text-zinc-400">It used none of them.</p>}
                {rest.length > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="w-fit cursor-pointer text-zinc-400 hover:text-zinc-200">Also recalled: {rest.length}</summary>
                    <div className="mt-3">
                      <MemoryList items={rest.map(listed)} />
                    </div>
                  </details>
                )}
              </>
            )}
          </div>
          <div role="status">
            <h3 className="mb-2 text-sm font-semibold">Saved from your message</h3>
            {saved.length > 0 ? (
              <MemoryList animate items={saved.map((n) => ({ id: n.id, content: n.content, type: n.memory_type }))} />
            ) : (
              <p className={`text-sm text-zinc-400 ${turn.open ? 'motion-safe:animate-pulse' : ''}`}>
                {turn.open ? 'Reading your message for facts' : 'No new fact came out of this message.'}
              </p>
            )}
            {turn.replaced.length > 0 && (
              <>
                <h3 className="mb-2 mt-6 text-sm font-semibold">Replaced by your message</h3>
                <div className="space-y-3">
                  {turn.replaced.map((r) => (
                    <Change key={r.before} {...r} />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export default function GraphExplorer() {
  const [graph, setGraph] = useState<Graph | null>(null)
  const [turn, setTurn] = useState<Turn | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [arrived, setArrived] = useState(0)
  const [said, setSaid] = useState<string[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [conversationId] = useState<string>(thisVisit)
  const [start] = useState(() => Math.floor(Math.random() * PAIRS.length))
  const currentRef = useRef(0)
  const quietRef = useRef(true)
  const knownRef = useRef(new Set<string>())

  /** Takes over what the engine holds now. Returns how many memories are new. */
  const take = useCallback((res: ExploreResponse): number => {
    const fresh = res.nodes.filter((n) => !knownRef.current.has(n.id))
    for (const n of fresh) knownRef.current.add(n.id)
    setNow(Date.now())
    setGraph((was) => {
      if (!was || res.listed) return { nodes: res.nodes, edges: res.edges }
      // A list that failed says nothing about what is gone.
      const ids = new Set(res.nodes.map((n) => n.id))
      return { nodes: [...res.nodes, ...was.nodes.filter((n) => !ids.has(n.id))], edges: [...was.edges, ...res.edges] }
    })
    return fresh.length
  }, [])

  const load = useCallback(async () => {
    try {
      take(await explore(SHARED_SESSION, '', 0, conversationId))
      setError('')
    } catch (e) {
      setError(messageOf(e))
    }
  }, [take, conversationId])

  useEffect(() => {
    // The state is set when the answer arrives, not in the effect itself.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  const loaded = graph !== null
  useEffect(() => {
    if (!loaded) return
    const id = setInterval(async () => {
      if (!quietRef.current || document.hidden) return
      try {
        setArrived(take(await explore(SHARED_SESSION, '', 0, conversationId)))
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

  async function submit(raw: string) {
    const text = raw.trim()
    if (!text || busy) return
    const current = ++currentRef.current
    const known = new Set(knownRef.current)
    const update = (change: Partial<Turn>) => setTurn((t) => (t?.id === current ? { ...t, ...change } : t))
    quietRef.current = false
    setBusy(true)
    setError('')
    setPicked(null)
    setInput('')
    setTurn({ id: current, text, answer: null, recalled: [], saved: [], replaced: [], answered: false, open: true })

    // A memory counts as saved from this message when it is new and the engine
    // did not put it down to somebody else's conversation.
    const settle = (res: ExploreResponse) => {
      take(res)
      const saved = res.nodes.filter((n) => !known.has(n.id) && n.created_at > 0 && !n.example && n.yours !== false)
      if (!saved.length) return false
      const ids = new Set(saved.map((n) => n.id))
      const byId = new Map(res.nodes.map((n) => [n.id, n.content]))
      update({
        saved: [...ids],
        replaced: toLinks(res.edges)
          .filter((l) => l.kind === 'replaces' && ids.has(l.a) && !ids.has(l.b))
          .map((l) => ({ before: byId.get(l.b) ?? '', now: byId.get(l.a) ?? '' })),
      })
      return true
    }

    try {
      const res = await explore(SHARED_SESSION, text, current, conversationId)
      if (currentRef.current !== current) return
      update({ answered: true, answer: res.response ?? null, recalled: res.recalled })
      setSaid((all) => [...all, text])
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
    for (let i = 0, landed = 0; i < 8 && landed < 2; i++) {
      await delay(1700)
      if (currentRef.current !== current) return
      try {
        if (settle(await explore(SHARED_SESSION, '', 0, conversationId))) landed++
      } catch {
        // The next look may work.
      }
      if (currentRef.current !== current) return
    }
    update({ open: false })
    quietRef.current = true
  }

  const nodes = useMemo(() => graph?.nodes ?? [], [graph])
  const links = useMemo(() => {
    const ids = new Set(nodes.map((n) => n.id))
    return toLinks(graph?.edges ?? []).filter((l) => ids.has(l.a) && ids.has(l.b))
  }, [graph, nodes])

  const mapNodes = useMemo<MapNode[]>(() => {
    const state = new Map<string, MapNode['state']>()
    for (const r of turn?.recalled ?? []) if (r.id) state.set(r.id, r.used ? 'used' : 'recalled')
    for (const id of turn?.saved ?? []) state.set(id, 'saved')
    const replaced = new Set(links.filter((l) => l.kind === 'replaces').map((l) => l.b))
    return [...nodes]
      .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1))
      .map((n) => ({
        id: n.id,
        content: n.content,
        memory_type: n.memory_type,
        state: state.get(n.id) ?? null,
        replaced: replaced.has(n.id),
        whose: whoseIs(n),
      }))
  }, [nodes, links, turn])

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

  const pickedNode = nodes.find((n) => n.id === picked)

  return (
    <Page
      wide
      title="Watch text become a knowledge graph"
      about="Write a sentence. MenteDB takes the facts out of it, links them to what it knows, and brings the right ones back when you ask. All visitors share this graph, so write nothing private."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit(input)
        }}
        className="mt-7 flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={600}
          aria-label="Tell the graph something, or ask it"
          placeholder="Tell it something, or ask"
          className={FIELD}
        />
        <button type="submit" disabled={!input.trim() || busy || !graph} className={PRIMARY}>
          {busy ? 'Sending' : 'Send'}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <Suggestion key={s} onClick={() => void submit(s)} disabled={busy || !graph}>
            {s}
          </Suggestion>
        ))}
      </div>

      {error && <Failed retry={graph ? undefined : () => void load()}>{error}</Failed>}
      {turn && <TurnCard turn={turn} nodes={nodes} />}

      <section aria-labelledby="graph" className="mt-10">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="graph" className="text-lg font-semibold">
            What the graph holds {graph && <span className="font-normal text-zinc-400">{nodes.length}</span>}
          </h2>
          <p role="status" className="text-sm text-zinc-400">
            {arrived > 0 && `${arrived === 1 ? 'A memory' : `${arrived} memories`} from other visitors just arrived. `}
            {graph && nodes.length > 0 && 'Choose a memory to see its links.'}
          </p>
        </div>
        {graph ? (
          nodes.length ? (
            <GraphMap nodes={mapNodes} links={links} picked={pickedNode ? picked : null} onPick={setPicked} />
          ) : (
            <p className="text-zinc-300">Nothing in here yet. Tell it the first thing.</p>
          )
        ) : (
          !error && (
            <div role="status" aria-label="Reading the shared graph" className="grid gap-3 motion-safe:animate-pulse sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="h-28 rounded-xl border border-zinc-800 bg-zinc-900/60" />
              ))}
            </div>
          )
        )}
      </section>
      <p className="mt-10 max-w-3xl text-sm text-zinc-400">
        The memories marked as example are ours, so the graph never starts empty. Every line is a relation that MenteDB
        recorded. The answers come from Amazon Nova Lite, which also says which memories it used. Everything is removed after
        about 3 hours.
      </p>
      {pickedNode && (
        <PickedMemory memory={pickedNode} whose={whoseIs(pickedNode)} nodes={nodes} links={links} now={now} onPick={setPicked} />
      )}
    </Page>
  )
}
