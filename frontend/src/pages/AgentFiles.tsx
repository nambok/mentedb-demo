import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  agentFileStatus,
  askAgentFile,
  ingestAgentFile,
  type AgentFileAskResponse,
  type AgentFileSide,
  type IngestStatus,
} from '../lib/api'

interface Preset {
  key: string
  name: string
  size: string
  fileTokens: number
  tasks: string[]
}

const PRESETS: Preset[] = [
  {
    key: 'codex',
    name: 'OpenAI codex',
    size: '22 KB AGENTS.md',
    fileTokens: 5600,
    tasks: [
      'Write a commit message for a fix that stops a crash when the TUI resizes',
      'How do I run the tests for a change inside codex-rs?',
      'Add a new subcommand flag and tell me what to update',
    ],
  },
  {
    key: 'kiali',
    name: 'Kiali',
    size: '70 KB AGENTS.md, the biggest',
    fileTokens: 17500,
    tasks: [
      'Add a Refresh button to the toolbar component',
      'What should I run before finishing a Go change?',
      'Write a table cell that shows the workload health label',
    ],
  },
  {
    key: 'temporal',
    name: 'Temporal',
    size: '8 KB AGENTS.md',
    fileTokens: 2100,
    tasks: [
      'Write a unit test for a new history service helper',
      'What is the process for adding a new proto field?',
      'Draft a PR description for a matching engine fix',
    ],
  },
]

/** Why the engine picked a rule, in a visitor's words. */
const REASONS: Record<string, string> = {
  relevant: 'fits the task',
  mode_rule: 'for this activity',
  situation: 'for this situation',
  pinned: 'always',
}

// Large files take a minute or two; past this nothing more is coming.
const INGEST_TIMEOUT_MS = 5 * 60 * 1000

/** Where the server stops an answer. */
const ANSWER_LIMIT = 1024

const NUM = new Intl.NumberFormat('en-US')

const seconds = (s: number) => `${s.toFixed(1)} s`

/** One of the two answers with what it took, or that it failed. */
function Side({
  title,
  about,
  side,
  most,
  accent,
}: {
  title: string
  about: string
  side: AgentFileAskResponse['whole'] | AgentFileAskResponse['memory']
  /** The larger of the two input counts, so both bars share a scale. */
  most: number
  accent: boolean
}) {
  const tone = accent ? 'text-emerald-300' : 'text-zinc-100'
  return (
    <article
      aria-label={title}
      className={`flex min-w-0 flex-col rounded-2xl border p-5 ${
        accent ? 'border-emerald-500/40 bg-emerald-500/[0.04]' : 'border-zinc-800 bg-zinc-900/40'
      }`}
    >
      <h3 className="text-base font-semibold text-zinc-50">{title}</h3>
      <p className="mt-0.5 text-sm text-zinc-400">{about}</p>
      {'error' in side ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-400/30 bg-red-400/[0.06] px-3 py-2.5 text-sm text-red-200">
          {side.error}
        </p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-[1.4fr_1fr_1fr] gap-x-4">
            <div>
              <dt className="text-[13px] text-zinc-400">Input tokens</dt>
              <dd className={`mt-0.5 text-2xl font-semibold tabular-nums tracking-tight ${tone}`}>
                {NUM.format(side.input_tokens)}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] text-zinc-400">Cost</dt>
              <dd className="mt-0.5 text-base font-medium leading-8 tabular-nums text-zinc-100">
                ${side.cost_usd.toFixed(6)}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] text-zinc-400">Time</dt>
              <dd className="mt-0.5 text-base font-medium leading-8 tabular-nums text-zinc-100">
                {seconds(side.model_seconds + ('memory_seconds' in side ? side.memory_seconds : 0))}
              </dd>
            </div>
          </dl>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800" aria-hidden>
            <div
              className={`h-full rounded-full ${accent ? 'bg-emerald-400' : 'bg-zinc-400'}`}
              style={{ width: `${Math.max(1, (side.input_tokens / Math.max(most, 1)) * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-[13px] text-zinc-400">
            {NUM.format(side.output_tokens)} output tokens
            {'memory_seconds' in side && `, ${seconds(side.memory_seconds)} of the time was finding the rules`}
          </p>
          <h4 className="mt-5 border-t border-zinc-800 pt-4 text-[13px] text-zinc-400">Its answer</h4>
          <div
            tabIndex={0}
            role="region"
            aria-label={`${title}: the answer`}
            className="prose-chat mt-2 min-w-0 text-zinc-200 [overflow-wrap:anywhere] md:max-h-[34rem] md:overflow-y-auto"
          >
            {side.answer ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{side.answer}</ReactMarkdown>
            ) : (
              <p className="text-zinc-400">The model sent an empty answer.</p>
            )}
          </div>
          {side.output_tokens >= ANSWER_LIMIT && (
            <p className="mt-3 text-[13px] text-amber-200">
              Cut off: the demo stops an answer at {NUM.format(ANSWER_LIMIT)} tokens.
            </p>
          )}
        </>
      )}
    </article>
  )
}

/** The difference in plain numbers, whichever way it went. */
function difference(whole: AgentFileSide, memory: AgentFileSide): string {
  const times = whole.input_tokens / Math.max(memory.input_tokens, 1)
  if (times >= 1.05) return `Memory sent ${times.toFixed(1)} times fewer input tokens than the whole file.`
  if (times <= 0.95) return 'This file is so short that sending all of it took fewer input tokens than the rules from memory.'
  return 'Both sent about the same number of input tokens. Memory pays off with bigger files.'
}

export default function AgentFiles() {
  const [sessionId] = useState(() => crypto.randomUUID())
  const [preset, setPreset] = useState<Preset | null>(PRESETS[0])
  const [pasted, setPasted] = useState('')
  // What was ingested, which the box above it may no longer say.
  const [ingested, setIngested] = useState('')
  const [pastedReady, setPastedReady] = useState(false)
  const [ingesting, setIngesting] = useState(false)
  const [ingestReport, setIngestReport] = useState<IngestStatus['report']>(null)
  const [ingestError, setIngestError] = useState('')
  const [prompt, setPrompt] = useState(PRESETS[0].tasks[0])
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState('')
  const [result, setResult] = useState<AgentFileAskResponse | null>(null)
  const [asked, setAsked] = useState('')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [])

  const sourceReady = preset !== null || pastedReady

  function choosePreset(p: Preset) {
    setPreset(p)
    setPrompt(p.tasks[0])
    setResult(null)
    setAskError('')
  }

  async function startIngest() {
    if (ingesting || pasted.trim().length < 200) return
    setPreset(null)
    setResult(null)
    setIngestError('')
    setIngestReport(null)
    setPastedReady(false)
    setIngesting(true)
    try {
      const { job_id } = await ingestAgentFile(sessionId, pasted)
      setIngested(pasted)
      const started = Date.now()
      const stop = () => {
        if (pollRef.current) clearInterval(pollRef.current)
        setIngesting(false)
      }
      pollRef.current = setInterval(async () => {
        const st = await agentFileStatus(job_id).catch(() => null)
        if (st?.status === 'done') {
          stop()
          setIngestReport(st.report ?? null)
          setPastedReady(true)
        } else if (st?.status === 'failed') {
          stop()
          setIngestError('This file could not be parsed. Please try another one.')
        } else if (Date.now() - started > INGEST_TIMEOUT_MS) {
          stop()
          setIngestError('Parsing took too long. Please try again or pick a preset.')
        }
      }, 2500)
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'Ingest failed')
      setIngesting(false)
    }
  }

  async function ask() {
    if (asking || !sourceReady || prompt.trim().length < 4) return
    setAsking(true)
    setAskError('')
    setResult(null)
    setAsked(prompt.trim())
    try {
      const res = await askAgentFile({
        session_id: sessionId,
        prompt,
        preset: preset?.key,
        file: preset ? undefined : ingested,
      })
      setResult(res)
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Ask failed')
    } finally {
      setAsking(false)
    }
  }

  const whole = result && !('error' in result.whole) ? result.whole : null
  const memory = result && !('error' in result.memory) ? result.memory : null
  const most = Math.max(whole?.input_tokens ?? 0, memory?.input_tokens ?? 0)

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 transition-colors hover:text-zinc-300"
        >
          <ArrowLeft size={15} /> All demos
        </Link>
        <a
          href="https://mentedb.com"
          className="text-sm font-semibold text-zinc-300 hover:text-emerald-400"
        >
          MenteDB
        </a>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
          Agent files as memory
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">
          Stop carrying your AGENTS.md on every turn
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Pick a real public agent file, or paste your own, and give the agent a
          task. The same model answers it twice: once with the whole file in its
          prompt, once with only the rules that MenteDB delivers for this task.
          Read both answers and see what each one took.{' '}
          <a
            href="https://mentedb.com/blog/infinite-context-window-for-ai-with-memory"
            className="text-emerald-400 hover:underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            How this was built and tested
          </a>
          .
        </p>

        {/* Step 1: source */}
        <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
            1. Choose the instruction file
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                onClick={() => choosePreset(p)}
                aria-pressed={preset?.key === p.key}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  preset?.key === p.key
                    ? 'border-emerald-500/60 bg-emerald-500/10'
                    : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-600'
                }`}
              >
                <div className="font-semibold">{p.name}</div>
                <div className="mt-1 text-xs text-zinc-400">{p.size}</div>
                <div className="mt-2 text-xs text-zinc-400">
                  About {NUM.format(p.fileTokens)} tokens on every turn
                </div>
              </button>
            ))}
          </div>

          <div className="mt-4">
            <textarea
              value={pasted}
              aria-label="Your own agent file"
              onChange={(e) => {
                setPasted(e.target.value)
                setPastedReady(false)
              }}
              placeholder="Or paste your own CLAUDE.md or AGENTS.md here, up to 200 KB"
              maxLength={200000}
              rows={4}
              className="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 text-sm text-zinc-200 placeholder-zinc-600 focus:border-emerald-500/50 focus:outline-none"
            />
            <div className="mt-2 flex items-center gap-3">
              <button
                onClick={startIngest}
                disabled={ingesting || pasted.trim().length < 200}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {ingesting ? 'Parsing in the background' : 'Ingest my file'}
              </button>
              {ingesting && (
                <span className="text-xs text-zinc-500">
                  Large files take a minute or two; rules become memories as it parses.
                </span>
              )}
              {pastedReady && ingestReport && (
                <span className="text-xs text-emerald-400">
                  {NUM.format(ingestReport.stored ?? 0)} memories stored,{' '}
                  {NUM.format(ingestReport.trigger_tagged ?? 0)} of them tied to an activity
                </span>
              )}
              {ingestError && <span role="alert" className="text-xs text-red-400">{ingestError}</span>}
            </div>
          </div>
        </section>

        {/* Step 2: ask */}
        <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
            2. Give the agent a task
          </h2>
          {preset && (
            <div className="mt-3 flex flex-wrap gap-2">
              {preset.tasks.map((t) => (
                <button
                  key={t}
                  onClick={() => setPrompt(t)}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                    prompt === t
                      ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
                      : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && ask()}
              aria-label="Task for the agent"
              maxLength={600}
              placeholder="Describe a task in this repository's world"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950/80 px-3 py-2 text-sm text-zinc-200 placeholder-zinc-600 focus:border-emerald-500/50 focus:outline-none"
            />
            <button
              onClick={ask}
              disabled={asking || !sourceReady || prompt.trim().length < 4}
              className="shrink-0 rounded-xl bg-emerald-500 px-5 py-2 text-sm font-medium text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {asking ? 'Asking' : 'Compare'}
            </button>
          </div>
          {!sourceReady && (
            <p className="mt-2 text-xs text-zinc-500">
              Pick a preset above or ingest your own file first.
            </p>
          )}
          {askError && <p role="alert" className="mt-2 text-xs text-red-400">{askError}</p>}
        </section>

        {/* Results */}
        <p role="status" className="sr-only">
          {asking ? 'Both sides are answering' : result ? 'Both sides are done' : ''}
        </p>
        {(asking || result) && (
          <section aria-labelledby="compare" className="mt-10">
            <h2 id="compare" className="text-lg font-semibold">
              Same model, same task
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-zinc-300">{asked}</p>
            {whole && memory && <p className="mt-3 text-sm font-medium text-emerald-300">{difference(whole, memory)}</p>}
            {asking && (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {['With the whole file', 'With rules from memory'].map((title) => (
                  <div key={title} className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
                    <p className="text-base font-semibold text-zinc-50">{title}</p>
                    <p className="mt-1 text-sm text-zinc-400 motion-safe:animate-pulse">Answering</p>
                    <div className="mt-5 h-7 w-28 rounded bg-zinc-800" />
                    <div className="mt-6 h-2.5 w-full rounded bg-zinc-800/80" />
                    <div className="mt-3 h-2.5 w-4/5 rounded bg-zinc-800/80" />
                    <div className="mt-3 h-2.5 w-3/5 rounded bg-zinc-800/80" />
                  </div>
                ))}
              </div>
            )}
            {result && (
              <>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <Side
                    title="With the whole file"
                    about="All of the file is in the prompt."
                    side={result.whole}
                    most={most}
                    accent={false}
                  />
                  <Side
                    title="With rules from memory"
                    about={
                      result.rules
                        ? `${result.rules.length} ${result.rules.length === 1 ? 'rule' : 'rules'} of the file in the prompt.`
                        : 'Only the rules that fit are in the prompt.'
                    }
                    side={result.memory}
                    most={most}
                    accent
                  />
                </div>

                {result.rules && (
                  <div className="mt-8">
                    <h3 className="text-base font-semibold">The rules memory delivered</h3>
                    {result.rules.length === 0 ? (
                      <p className="mt-1 text-sm text-zinc-400">
                        No rule of the file fitted this task, so this side answered without any.
                      </p>
                    ) : (
                      <>
                        <p className="mt-1 text-sm text-zinc-400">
                          The whole file holds these and all the others. Read both answers against them.
                        </p>
                        <ul className="mt-3 grid gap-x-8 md:grid-cols-2">
                          {result.rules.map((r) => (
                            <li key={r.content} className="border-t border-zinc-800 py-3 text-sm leading-relaxed text-zinc-200">
                              {r.content}
                              <span className="mt-0.5 block text-[13px] text-emerald-300">
                                {REASONS[r.reason] ?? r.reason.replace(/_/g, ' ')}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                )}

                <p className="mt-6 max-w-3xl text-[13px] leading-relaxed text-zinc-400">
                  Tokens are those Amazon Bedrock reports for each answer. The cost is these tokens at the public price
                  of {result.model}, ${result.price_per_million.input} per million input tokens and $
                  {result.price_per_million.output} per million output tokens. Prompt caching, which lowers the price of
                  repeated text, is not used. Storing the file and finding the rules is not in the cost.
                </p>
              </>
            )}
          </section>
        )}

        <p className="mt-10 text-[13px] text-zinc-400">
          A larger test, where plain checks instead of a reader decide whether a rule was followed, is public.{' '}
          <a
            href="https://github.com/nambok/mentedb/tree/main/benchmarks/agent_file"
            className="text-zinc-200 underline decoration-zinc-600 underline-offset-2 hover:text-emerald-300"
            target="_blank"
            rel="noopener noreferrer"
          >
            Run it yourself
          </a>
          . The three files stay under the licences of their authors.
        </p>
      </main>
    </div>
  )
}
