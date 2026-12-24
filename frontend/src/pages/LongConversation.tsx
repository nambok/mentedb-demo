import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowLeft, Loader2, MessageSquarePlus, Pause, Play, Undo2 } from 'lucide-react'
import StoryLog from '../components/StoryLog'
import TokenChart from '../components/TokenChart'
import { SESSIONS } from '../data/longConversation'
import { askLong, longRecord, type LongAnswer, type LongMemorySide, type LongSide } from '../lib/api'
import type { ConversationRecord } from '../lib/longPrompt'
import { conversationGrowth, type Point } from '../lib/longRecord'

const QUESTIONS = [
  { about: 'Said in the first session', text: 'How many wheels did we lose in August, and why?' },
  { about: 'Changed later on', text: 'What sets off a temperature alarm in cellar 2 now?' },
  { about: 'A wish that shapes the answer', text: 'Write a short note for the board about where we stand.' },
  { about: 'Spread over several sessions', text: 'What did we try or decide and later drop, and why?' },
  { about: 'Where it stopped', text: 'What was the last thing we worked on?' },
  { about: 'Never mentioned', text: 'Which bank does the co-op use?' },
]

/** Why the engine sent a memory, in a visitor's words. */
const REASONS: Record<string, string> = {
  relevant: 'fits the question',
  mode_rule: 'for this activity',
  situation: 'for this situation',
  pinned: 'always',
  last_work: 'latest work',
  about_user: 'about Ines',
  due: 'due now',
  moment: 'for this moment',
}

// As many as the API takes.
const MOST_FOLLOW_UPS = 3
const PLAY_MS = 350

const NUM = new Intl.NumberFormat('en-US')
const dollars = (usd: number) => `$${usd.toFixed(5)}`

const TEXT_ONLY = conversationGrowth()
const MESSAGES = TEXT_ONLY.points.length
const inTotal = (points: Point[]) => points.reduce<Point[]>((all, p) => {
  const before = all.at(-1)
  return [
    ...all,
    {
      session: p.session,
      without: p.without + (before?.without ?? 0),
      with: p.with === null ? null : p.with + (before?.with ?? 0),
    },
  ]
}, [])

interface Asked {
  id: string
  question: string
  answer?: LongAnswer
  error?: string
}

const failed = (side: LongSide | { error: string }): side is { error: string } => 'error' in side
const textOf = (side: LongSide | { error: string } | undefined) => (side && !failed(side) ? side.answer : '')

function Side({
  title,
  sent,
  side,
}: {
  title: string
  sent: string
  side: LongSide | LongMemorySide | { error: string }
}) {
  const memory = 'memories' in side ? side : null
  return (
    <section
      className={`flex min-w-0 flex-col rounded-2xl border p-4 sm:p-5 ${
        title.startsWith('With ') ? 'border-emerald-500/30 bg-emerald-500/[0.04]' : 'border-zinc-800 bg-zinc-900/50'
      }`}
    >
      <h4 className="font-semibold text-zinc-100">{title}</h4>
      <p className="text-xs text-zinc-400">{sent}</p>
      {failed(side) ? (
        <p role="alert" className="mt-4 text-sm text-red-300">
          {side.error}
        </p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-3 gap-3">
            {[
              ['Input tokens', NUM.format(side.input_tokens)],
              ['Cost', dollars(side.cost_usd)],
              ['Time', `${(side.model_seconds + (memory?.memory_seconds ?? 0)).toFixed(1)} s`],
            ].map(([name, value]) => (
              <div key={name}>
                <dt className="text-xs text-zinc-400">{name}</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-100 sm:text-xl">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="prose-chat mt-4 min-w-0 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5 text-zinc-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{side.answer}</ReactMarkdown>
          </div>
          {memory && (
            <details className="mt-4 text-sm" open={memory.memories.length > 0 && memory.memories.length <= 4}>
              <summary className="cursor-pointer text-zinc-300 hover:text-zinc-100">
                {memory.memories.length === 0
                  ? 'No memory came back'
                  : `${memory.memories.length} ${memory.memories.length === 1 ? 'memory' : 'memories'} came back in ${memory.memory_seconds.toFixed(1)} s`}
              </summary>
              <ul className="mt-3 space-y-2">
                {memory.memories.map((m, i) => (
                  <li
                    key={i}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-sm text-zinc-300"
                  >
                    <span className="inline-block rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                      {REASONS[m.reason] ?? m.reason}
                    </span>
                    <span className="mt-1.5 line-clamp-4 whitespace-pre-line break-words">{m.content}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}

/** What the two measurements say, and no more than that. */
function Compared({ answer, fresh }: { answer: LongAnswer; fresh: boolean }) {
  if (failed(answer.without) || failed(answer.with)) return null
  const [without, withMemory] = [answer.without.input_tokens, answer.with.input_tokens]
  if (!without || !withMemory) return null
  if (fresh) {
    return (
      <p className="text-sm text-zinc-300">
        The side without MenteDB started with nothing. The other one started with{' '}
        {answer.with.memories.length} memories.
      </p>
    )
  }
  const times = without / withMemory
  return (
    <p className="text-sm text-zinc-300">
      {times >= 1.05
        ? `${times.toFixed(1)} times fewer input tokens for this question with MenteDB.`
        : 'No fewer input tokens for this question with MenteDB.'}
    </p>
  )
}

export default function LongConversation() {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(MESSAGES)
  const [playing, setPlaying] = useState(false)
  const [follow, setFollow] = useState(false)
  const [total, setTotal] = useState(false)

  // Undefined until the answer is here, null when nothing has been recorded.
  const [record, setRecord] = useState<ConversationRecord | null>()
  const [recordError, setRecordError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    longRecord(controller.signal).then(setRecord, (err) => {
      if (!controller.signal.aborted) setRecordError(err instanceof Error ? err.message : String(err))
    })
    return () => controller.abort()
  }, [])
  const growth = useMemo(() => conversationGrowth(record), [record])

  const [visit, setVisit] = useState(() => ({ id: crypto.randomUUID() as string, fresh: false }))
  const [asked, setAsked] = useState<Asked[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const requestRef = useRef<AbortController | null>(null)
  useEffect(() => () => requestRef.current?.abort(), [])

  const running = playing && shown < MESSAGES
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setShown((n) => Math.min(n + 1, MESSAGES)), PLAY_MS)
    return () => clearInterval(timer)
  }, [running])

  const play = () => {
    setFollow(true)
    if (running) return setPlaying(false)
    const from = shown >= MESSAGES ? 0 : shown
    if (reduced) {
      // One session at a time, each time the button is pressed.
      const session = from === 0 ? 0 : TEXT_ONLY.points[from - 1].session + 1
      setShown(TEXT_ONLY.points.findLastIndex((p) => p.session === session) + 1)
      return
    }
    setShown(Math.max(from, 1))
    setPlaying(true)
  }

  const start = (fresh: boolean) => {
    requestRef.current?.abort()
    setBusy(false)
    setAsked([])
    setVisit({ id: crypto.randomUUID(), fresh })
  }

  const ask = async (question: string) => {
    if (busy || question.trim().length < 2) return
    const controller = new AbortController()
    requestRef.current = controller
    const id: string = crypto.randomUUID()
    const follows_up = asked
      .filter((a) => a.answer)
      .slice(-MOST_FOLLOW_UPS)
      .map((a) => ({
        question: a.question,
        without: textOf(a.answer?.without),
        with: textOf(a.answer?.with),
      }))
    const finish = (result: Partial<Asked>) =>
      setAsked((all) => all.map((a) => (a.id === id ? { ...a, ...result } : a)))
    setBusy(true)
    setText('')
    setAsked((all) => [...all, { id, question }])
    try {
      const answer = await askLong(
        { session_id: visit.id, question, new_conversation: visit.fresh, follows_up },
        controller.signal,
      )
      finish({ answer })
    } catch (err) {
      if (controller.signal.aborted) return
      finish({ error: err instanceof Error ? err.message : 'Something went wrong. Please try again.' })
    }
    if (!controller.signal.aborted) setBusy(false)
  }

  const points = total ? inTotal(growth.points) : growth.points
  const now = points[shown - 1]
  const newestFirst = useMemo(() => [...asked].reverse(), [asked])
  const price = asked.findLast((a) => a.answer)?.answer?.price_per_million

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 2xl:max-w-[1440px]">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-zinc-200"
        >
          <ArrowLeft size={15} /> All demos
        </Link>
        <a href="https://mentedb.com" className="text-sm font-semibold text-zinc-300 hover:text-emerald-400">
          MenteDB
        </a>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-2 2xl:max-w-[1440px]">
        <div className="max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight">One long conversation, with and without MenteDB</h1>
          <p className="mt-3 text-zinc-400">
            Ines and her agent build a temperature alarm for the cellars of a cheese co-op: {SESSIONS.length}{' '}
            sessions, {MESSAGES} messages, six weeks. A model remembers nothing by itself, so without a memory
            the whole conversation is sent again with every message. With MenteDB only the memories that fit
            the message are sent, and the last few messages.
          </p>
        </div>

        <section aria-labelledby="grows" className="mt-8 grid gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            <h2 id="grows" className="mb-3 flex min-h-9 items-center text-lg font-semibold">
              The conversation
            </h2>
            <StoryLog shown={shown} follow={follow} />
          </div>

          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">What each message sends</h2>
              <div role="group" aria-label="What the chart shows" className="flex rounded-lg border border-zinc-800 p-0.5">
                {[
                  { name: 'Per message', value: false },
                  { name: 'In total', value: true },
                ].map((o) => (
                  <button
                    key={o.name}
                    onClick={() => setTotal(o.value)}
                    aria-pressed={total === o.value}
                    className={`cursor-pointer rounded-md px-3 py-1 text-sm transition-colors ${
                      total === o.value ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {o.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5">
              <dl className="mb-4 grid grid-cols-2 gap-4">
                <div>
                  <dt className="flex items-center gap-2 text-sm text-zinc-300">
                    <span className="h-0.5 w-4 rounded bg-zinc-400" aria-hidden /> Without MenteDB
                  </dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">{NUM.format(now.without)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-2 text-sm text-zinc-300">
                    <span className="h-0.5 w-4 rounded bg-emerald-400" aria-hidden /> With MenteDB
                  </dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">
                    {now.with === null ? (
                      <span className="text-sm font-normal text-zinc-400">{record === null ? 'Not recorded yet' : recordError ? 'Not available' : 'Loading'}</span>
                    ) : (
                      NUM.format(now.with)
                    )}
                  </dd>
                </div>
              </dl>
              <TokenChart
                points={points}
                shown={shown}
                measured={growth.measured}
                label={`Input tokens ${total ? 'in total' : 'per message'} as the conversation grows. The numbers are in the table below.`}
              />

              <div className="mt-4 flex items-center gap-3">
                <button
                  onClick={play}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-sm font-medium text-zinc-950 transition-colors hover:bg-emerald-400"
                >
                  {running ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
                  {running ? 'Pause' : reduced ? 'Next session' : 'Play'}
                </button>
                <input
                  type="range"
                  min={1}
                  max={MESSAGES}
                  value={shown}
                  onChange={(e) => {
                    setPlaying(false)
                    setFollow(true)
                    setShown(Number(e.target.value))
                  }}
                  aria-label="Message"
                  aria-valuetext={`Message ${shown} of ${MESSAGES}, session ${now.session + 1}`}
                  className="min-w-0 flex-1 cursor-pointer accent-emerald-500"
                />
                <span className="shrink-0 text-xs tabular-nums text-zinc-400">
                  {shown} of {MESSAGES}
                </span>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-zinc-400">
                {growth.measured
                  ? 'Input tokens as the model counted them when the conversation was loaded.'
                  : 'Estimated from the length of the text, four characters to a token. The answers below are measured.'}
                {record === null &&
                  ' The line with MenteDB is recorded while the conversation is loaded, and that is still going on.'}
                {recordError && ` ${recordError}`}
              </p>
              <details className="mt-3 text-xs">
                <summary className="cursor-pointer text-zinc-300 hover:text-zinc-100">Show the numbers</summary>
                <table className="mt-2 w-full tabular-nums text-zinc-300">
                  <caption className="sr-only">
                    Input tokens {total ? 'in total' : 'per message'} at the end of each session
                  </caption>
                  <thead>
                    <tr className="text-left text-zinc-400">
                      <th scope="col" className="py-1 font-normal">
                        End of session
                      </th>
                      <th scope="col" className="py-1 text-right font-normal">
                        Without
                      </th>
                      <th scope="col" className="py-1 text-right font-normal">
                        With
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {SESSIONS.map((s, i) => {
                      const p = points[points.findLastIndex((q) => q.session === i)]
                      return (
                        <tr key={s.id} className="border-t border-zinc-800">
                          <th scope="row" className="py-1 text-left font-normal">
                            {i + 1}
                          </th>
                          <td className="py-1 text-right">{NUM.format(p.without)}</td>
                          <td className="py-1 text-right">{p.with === null ? 'not recorded' : NUM.format(p.with)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </details>
            </div>
          </div>
        </section>

        <section aria-labelledby="ask" className="mt-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 id="ask" className="text-lg font-semibold">
                {visit.fresh ? 'Ask in a new conversation' : 'Now ask as Ines'}
              </h2>
              <p role="status" className="mt-1 text-sm text-zinc-400">
                {visit.fresh
                  ? 'A new conversation has begun. Without MenteDB nothing of the six weeks is there any more. With MenteDB the memories still are.'
                  : 'Your question goes on from the end of the long conversation. The same model answers it twice with the same instructions.'}
              </p>
            </div>
            <button
              onClick={() => start(!visit.fresh)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-sm text-zinc-200 transition-colors hover:border-zinc-500"
            >
              {visit.fresh ? <Undo2 size={14} aria-hidden /> : <MessageSquarePlus size={14} aria-hidden />}
              {visit.fresh ? 'Back to the long conversation' : 'Start a new conversation'}
            </button>
          </div>

          {record === null && (
            <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-4 py-3 text-sm text-amber-100">
              The conversation is still being loaded into MenteDB, so the side with MenteDB may not find everything yet.
            </p>
          )}

          <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {QUESTIONS.map((q) => (
              <button
                key={q.text}
                onClick={() => void ask(q.text)}
                disabled={busy}
                className="flex flex-col rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-left transition-colors enabled:cursor-pointer enabled:hover:border-zinc-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="block text-xs text-zinc-400">{q.about}</span>
                <span className="mt-0.5 block text-sm text-zinc-100">{q.text}</span>
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void ask(text.trim())
            }}
            className="mt-3 flex gap-2"
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Your own question"
              maxLength={400}
              placeholder="Or ask anything else about the project"
              className="w-full min-w-0 rounded-xl border border-zinc-700 bg-zinc-950/80 px-3.5 py-2.5 text-sm text-zinc-200 placeholder-zinc-500 focus:border-emerald-500/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || text.trim().length < 2}
              className="shrink-0 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-medium text-zinc-950 transition-colors enabled:cursor-pointer enabled:hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? 'Asking' : 'Ask'}
            </button>
          </form>

          <div aria-live="polite" className="mt-6 space-y-8">
            {newestFirst.map((a) => (
              <article key={a.id} className="space-y-4">
                <h3 className="text-base font-medium text-zinc-100">{a.question}</h3>
                {a.error && (
                  <p role="alert" className="text-sm text-red-300">
                    {a.error}
                  </p>
                )}
                {!a.answer && !a.error && (
                  <p className="flex items-center gap-2 text-sm text-zinc-400">
                    <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden />
                    Both sides are answering
                  </p>
                )}
                {a.answer && (
                  <>
                    <Compared answer={a.answer} fresh={visit.fresh && a.id === asked[0].id} />
                    <div className="grid items-start gap-4 md:grid-cols-2 lg:gap-6">
                      <Side
                        title="Without MenteDB"
                        sent={
                          visit.fresh ? 'Sent: this new conversation, nothing else' : 'Sent: the whole conversation'
                        }
                        side={a.answer.without}
                      />
                      <Side
                        title="With MenteDB"
                        sent={
                          visit.fresh
                            ? 'Sent: this new conversation and the memories'
                            : 'Sent: the last few messages and the memories'
                        }
                        side={a.answer.with}
                      />
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="how" className="mt-14 max-w-3xl border-t border-zinc-800 pt-6 text-sm text-zinc-400">
          <h2 id="how" className="font-semibold text-zinc-200">
            How this is measured
          </h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>
              Tokens are those Amazon Bedrock reports for each answer. The cost is these tokens at the public price
              of Amazon Nova Lite
              {price ? `, $${price.input} per million input tokens and $${price.output} per million output tokens` : ''}.
              Prompt caching, which lowers the price of repeated text, is not used.
            </li>
            <li>
              The cost is that of the answering model. What it takes to store and find the memories is not in it.
            </li>
            <li>
              The time is measured on our server. With MenteDB it includes finding the memories.
            </li>
            <li>
              Ines, the co-op and the conversation are made up. All visitors read the same stored copy, and your
              questions are not saved in it.
            </li>
          </ul>
        </section>
      </main>
    </div>
  )
}
