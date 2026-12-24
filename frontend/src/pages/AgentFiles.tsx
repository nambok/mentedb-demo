import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import {
  AnswerCard,
  AnswerToCome,
  Choice,
  FIELD,
  Failed,
  Figures,
  LINK,
  Markdown,
  PRIMARY,
  Page,
  SECONDARY,
  Suggestion,
} from '../components/ui'
import { NUM, count } from '../lib/format'
import { AGENT_FILES, type AgentFile } from '../data/agentFileTasks'
import {
  agentFileStatus,
  askAgentFile,
  ingestAgentFile,
  judgeAgentFile,
  type AgentFileAskResponse,
  type AgentFileSide,
  type JudgedSide,
  type Judgement,
} from '../lib/api'

// Off until checks/judge.mjs has shown, against the live demo, that the verdict
// stays the same whichever answer is read first.
const SHOW_VERDICT = false

type SourceId = AgentFile['id'] | 'own'

/** Why the engine picked a rule, in a visitor's words. */
const REASONS: Record<string, string> = {
  relevant: 'Fits the task',
  mode_rule: 'For this kind of work',
  situation: 'For this situation',
  pinned: 'Always sent',
}

const OWN_MIN = 200
const OWN_MAX = 200_000
// Large files take a minute or two; past this nothing more is coming.
const READING_LIMIT_MS = 5 * 60 * 1000
/** Where the server stops an answer. */
const ANSWER_LIMIT = 1024

const messageOf = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.'

const isAnswer = <T extends AgentFileSide>(side: T | { error: string } | undefined): side is T =>
  !!side && !('error' in side)

/** What came out, whichever way it went. Fewer tokens are only good news when the
 *  answer is as good. */
function headline(whole: AgentFileSide, memory: AgentFileSide, rules: number, verdict: Judgement | null) {
  if (!rules) return { text: 'MenteDB found no rule for this task, so its side answered without any.', good: false }
  const times = whole.input_tokens / Math.max(memory.input_tokens, 1)
  const tokens =
    times >= 1.05
      ? `${times.toFixed(1)} times fewer input tokens with MenteDB`
      : times <= 0.95
        ? 'More input tokens with MenteDB, this file is that short'
        : 'About the same number of input tokens on both sides'
  if (!verdict) return { text: `${tokens}. Read both answers to see which one is better.`, good: false }
  const by = verdict.scores.memory - verdict.scores.whole
  if (by < 0) return { text: `A model found the answer with the whole file better. ${tokens}.`, good: false }
  return { text: `${by > 0 ? 'A model found the answer with MenteDB better' : 'A model found both answers equally good'}. ${tokens}.`, good: true }
}

function Side({
  memory,
  side,
  sent,
  score,
}: {
  memory?: boolean
  side: AgentFileAskResponse['whole'] | AgentFileAskResponse['memory'] | undefined
  sent: string
  score?: string
}) {
  return (
    <AnswerCard title={memory ? 'With MenteDB' : 'With the whole file'} sent={sent} memory={memory}>
      {!side ? (
        <AnswerToCome label="Waiting for this answer" />
      ) : !isAnswer(side) ? (
        <Failed>{side.error}</Failed>
      ) : (
        <>
          <Figures
            items={[
              ...(score ? ([['Score', score]] as Array<[string, string]>) : []),
              ['Input tokens', NUM.format(side.input_tokens)],
              ['Cost', `$${side.cost_usd.toFixed(5)}`],
              ['Time', `${(side.model_seconds + ('memory_seconds' in side ? side.memory_seconds : 0)).toFixed(1)} s`],
            ]}
          />
          <div className="mt-4 border-t border-zinc-800 pt-4">
            <Markdown>{side.answer || 'The model sent an empty answer.'}</Markdown>
          </div>
          {side.output_tokens >= ANSWER_LIMIT && (
            <p className="mt-3 text-sm text-amber-200">Cut off: this demo stops an answer at {NUM.format(ANSWER_LIMIT)} tokens.</p>
          )}
        </>
      )}
    </AnswerCard>
  )
}

function Mark({ side }: { side: JudgedSide }) {
  return (
    <>
      <span className={`flex items-center gap-1.5 text-sm ${side.followed ? 'text-emerald-300' : 'text-amber-300'}`}>
        {side.followed ? <Check size={15} aria-hidden /> : <X size={15} aria-hidden />}
        {side.followed ? 'Followed' : 'Broken'}
      </span>
      <span className="mt-0.5 block break-words text-sm text-zinc-400">{side.proof ?? 'Not in the answer'}</span>
    </>
  )
}

function Verdict({ verdict }: { verdict: Judgement }) {
  return (
    <section aria-labelledby="verdict" className="mt-10">
      <h2 id="verdict" className="text-lg font-semibold">
        What a model says about the two answers
      </h2>
      <p className="mt-2 max-w-3xl text-zinc-300">{verdict.difference}</p>
      {verdict.rules.length > 0 && (
        <table className="mt-5 w-full table-fixed border-collapse text-left align-top max-sm:block">
          <caption className="sr-only">Rules of the file for this task, and whether each answer follows them</caption>
          <thead className="text-sm text-zinc-400 max-sm:block">
            <tr className="border-b border-zinc-800 max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-4">
              <th scope="col" className="hidden w-1/2 py-2 pr-6 font-normal sm:table-cell">
                Rule of the file for this task
              </th>
              <th scope="col" className="py-2 pr-4 font-normal">
                Whole file
              </th>
              <th scope="col" className="py-2 font-normal">
                MenteDB
              </th>
            </tr>
          </thead>
          <tbody className="max-sm:block">
            {verdict.rules.map((r) => (
              <tr key={r.rule} className="border-b border-zinc-800 align-top max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-4">
                <th scope="row" className="break-words py-3 pr-6 text-sm font-normal text-zinc-200 max-sm:col-span-2 max-sm:pb-0">
                  <Markdown>{r.rule}</Markdown>
                </th>
                <td className="py-3 pr-4">
                  <Mark side={r.whole} />
                </td>
                <td className="py-3">
                  <Mark side={r.memory} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-3 max-w-3xl text-sm text-zinc-400">
        Judged by {verdict.model}, the model that also wrote both answers. It got the file, the task and the two answers
        without being told which is which. Every rule here was checked to stand in the file word for word. It is one
        model&apos;s opinion, so read the answers too.
      </p>
    </section>
  )
}

interface Asked {
  task: string
  source: SourceId
  result?: AgentFileAskResponse
  error?: string
  verdict?: Judgement | { error: string }
}

export default function AgentFiles() {
  const [sessionId] = useState<string>(() => crypto.randomUUID())
  const [source, setSource] = useState<SourceId>('codex')
  const [text, setText] = useState('')
  const [asked, setAsked] = useState<Asked | null>(null)
  const requestRef = useRef<AbortController | null>(null)

  const [own, setOwn] = useState('')
  // What was read in, which the box may no longer say.
  const [ownRead, setOwnRead] = useState('')
  const [ownState, setOwnState] = useState<'idle' | 'reading' | 'ready'>('idle')
  const [ownNote, setOwnNote] = useState('')
  const [ownError, setOwnError] = useState('')
  const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  useEffect(
    () => () => {
      clearInterval(pollRef.current)
      requestRef.current?.abort()
    },
    [],
  )

  const preset = AGENT_FILES.find((s) => s.id === source)
  const ready = !!preset || ownState === 'ready'
  const busy = !!asked && !asked.result && !asked.error

  const ask = useCallback(
    async (task: string, from: SourceId, file?: string) => {
      requestRef.current?.abort()
      const controller = new AbortController()
      requestRef.current = controller
      const update = (change: Partial<Asked>) => {
        if (!controller.signal.aborted) setAsked((a) => a && { ...a, ...change })
      }
      const about = from === 'own' ? { file } : { preset: from }
      setText('')
      setAsked({ task, source: from })
      let result: AgentFileAskResponse
      try {
        result = await askAgentFile({ session_id: sessionId, prompt: task, ...about })
        update({ result })
      } catch (err) {
        update({ error: messageOf(err) })
        return
      }
      if (!SHOW_VERDICT || controller.signal.aborted || !isAnswer(result.whole) || !isAnswer(result.memory)) return
      try {
        const answers = { whole: result.whole.answer, memory: result.memory.answer }
        update({ verdict: await judgeAgentFile({ prompt: task, answers, ...about }, controller.signal) })
      } catch (err) {
        update({ verdict: { error: messageOf(err) } })
      }
    },
    [sessionId],
  )

  // The page opens with a comparison, so there is something to see at once.
  const openedRef = useRef(false)
  useEffect(() => {
    if (openedRef.current) return
    openedRef.current = true
    void ask(AGENT_FILES[0].tasks[0], AGENT_FILES[0].id)
  }, [ask])

  const choose = (id: SourceId) => {
    setSource(id)
    const next = AGENT_FILES.find((s) => s.id === id)
    if (next) void ask(next.tasks[0], next.id)
    else {
      requestRef.current?.abort()
      setAsked(null)
    }
  }

  const readOwn = async () => {
    setOwnState('reading')
    setOwnError('')
    const stop = (state: 'idle' | 'ready') => {
      clearInterval(pollRef.current)
      setOwnState(state)
    }
    try {
      const { job_id } = await ingestAgentFile(sessionId, own)
      setOwnRead(own)
      const started = Date.now()
      pollRef.current = setInterval(async () => {
        const st = await agentFileStatus(job_id).catch(() => null)
        if (st?.status === 'done') {
          stop('ready')
          setOwnNote(`${count(st.report?.stored ?? 0, 'rule is', 'rules are')} in memory. Give the agent a task.`)
        } else if (st?.status === 'failed') {
          stop('idle')
          setOwnError('This file could not be read. Please try another one.')
        } else if (Date.now() - started > READING_LIMIT_MS) {
          stop('idle')
          setOwnError('Reading the file took too long. Please try again, or pick one of the three files.')
        }
      }, 2500)
    } catch (err) {
      stop('idle')
      setOwnError(messageOf(err))
    }
  }

  const result = asked?.result
  const [whole, memory] = [result?.whole, result?.memory]
  const verdict = asked?.verdict && !('error' in asked.verdict) ? asked.verdict : null
  const judging = SHOW_VERDICT && isAnswer(whole) && isAnswer(memory) && !asked?.verdict
  const lead = isAnswer(whole) && isAnswer(memory) ? headline(whole, memory, result?.rules?.length ?? 0, verdict) : null
  const score = (n: number | undefined) =>
    n !== undefined ? `${n} of 10` : judging ? '…' : undefined

  return (
    <Page
      title="Stop carrying your AGENTS.md on every turn"
      about="An instruction file is usually sent whole with every task. MenteDB reads it once and then sends only the rules that fit. The same model does the same task both ways."
    >
      <section aria-label="Choose a file and a task" className="mt-7">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Choice
            label="Instruction file"
            options={[...AGENT_FILES, { id: 'own' as const, name: 'Your own file' }]}
            value={source}
            onChange={choose}
          />
          <p className="text-sm text-zinc-400">{preset?.about ?? 'A CLAUDE.md, AGENTS.md or .cursorrules, up to 200 KB.'}</p>
        </div>

        {!preset && (
          <div className="mt-4">
            <textarea
              value={own}
              aria-label="Your own instruction file"
              onChange={(e) => {
                setOwn(e.target.value)
                if (ownState === 'ready') setOwnState('idle')
              }}
              placeholder="Paste the file here"
              maxLength={OWN_MAX}
              rows={6}
              className={`${FIELD} resize-y`}
            />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button onClick={() => void readOwn()} disabled={ownState !== 'idle' || own.trim().length < OWN_MIN} className={SECONDARY}>
                {ownState === 'reading' ? 'Reading the file' : 'Read it into MenteDB'}
              </button>
              <p role="status" className="text-sm text-zinc-400">
                {ownState === 'reading'
                  ? 'A large file takes a minute or two.'
                  : ownState === 'ready'
                    ? ownNote
                    : own.trim().length > 0 && own.trim().length < OWN_MIN
                      ? `At least ${OWN_MIN} characters are needed.`
                      : ''}
              </p>
            </div>
            {ownError && <Failed>{ownError}</Failed>}
          </div>
        )}

        {preset && (
          <div className="mt-4 flex flex-wrap gap-2">
            {preset.tasks.map((t) => (
              <Suggestion key={t} onClick={() => void ask(t, preset.id)} disabled={busy} chosen={asked?.task === t}>
                {t}
              </Suggestion>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && ready && text.trim().length >= 4) void ask(text.trim(), source, ownRead)
          }}
          className="mt-3 flex gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Your own task for the agent"
            maxLength={600}
            disabled={!ready}
            placeholder={ready ? 'Or give the agent a task of your own' : 'Read your file in first'}
            className={FIELD}
          />
          <button type="submit" disabled={busy || !ready || text.trim().length < 4} className={PRIMARY}>
            {busy ? 'Working' : 'Compare'}
          </button>
        </form>
      </section>

      <p role="status" className="sr-only">
        {busy ? 'Both answers are being written' : lead ? lead.text : ''}
      </p>
      {asked && (
        <section aria-labelledby="task" className="mt-7">
          <h2 id="task" className="text-lg font-semibold">
            {asked.task}
          </h2>
          {asked.error ? (
            <Failed retry={() => void ask(asked.task, asked.source, ownRead)}>{asked.error}</Failed>
          ) : (
            <>
              <p className={`mt-1 min-h-7 text-lg font-semibold ${lead?.good ? 'text-emerald-300' : 'text-zinc-300'}`}>
                {lead?.text}
              </p>
              {judging && <p className="text-sm text-zinc-400">A model is reading both answers without knowing which is which.</p>}
              {asked.verdict && 'error' in asked.verdict && <p className="text-sm text-zinc-400">{asked.verdict.error}</p>}
              <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
                <Side side={whole} sent="Sent: the task and all of the file" score={score(verdict?.scores.whole)} />
                <Side
                  memory
                  side={memory}
                  sent={result?.rules ? `Sent: the task and ${result.rules.length ? count(result.rules.length, 'rule', 'rules') : 'no rule'}` : 'Sent: the task and the rules that fit'}
                  score={score(verdict?.scores.memory)}
                />
              </div>
              {verdict && <Verdict verdict={verdict} />}
              {result?.rules && (
                <section aria-labelledby="rules" className="mt-10">
                  <h2 id="rules" className="text-lg font-semibold">
                    The rules MenteDB sent
                  </h2>
                  {result.rules.length === 0 && (
                    <p className="mt-1 text-sm text-zinc-400">None this time.</p>
                  )}
                  <ul className="mt-3 gap-x-10 md:columns-2">
                    {result.rules.map((r) => (
                      <li key={r.content} className="break-inside-avoid border-t border-zinc-800 py-3 text-sm">
                        <Markdown>{r.content}</Markdown>
                        <span className="mt-0.5 block text-xs text-zinc-400">{REASONS[r.reason] ?? r.reason.replace(/_/g, ' ')}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {result && (
                <p className="mt-8 max-w-3xl text-sm text-zinc-400">
                  Both answers come from {result.model}, with the same instructions. Tokens are counted by the model, and
                  the cost is its public price of ${result.price_per_million.input} per million input tokens and $
                  {result.price_per_million.output} per million output tokens. Prompt caching is not used. Reading the file
                  in and finding the rules is not in the cost. The files stay under the licences of their authors. There is
                  also{' '}
                  <a className={LINK} href="https://github.com/nambok/mentedb/tree/main/benchmarks/agent_file" target="_blank" rel="noopener noreferrer">
                    a larger test you can run yourself
                  </a>
                  .
                </p>
              )}
            </>
          )}
        </section>
      )}
    </Page>
  )
}
