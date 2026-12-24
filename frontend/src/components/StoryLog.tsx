import { memo, useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { PERSON, SESSIONS, type Exchange } from '../data/longConversation'

const DAY = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', timeZone: 'UTC' })

const Said = memo(function Said({ exchange }: { exchange: Exchange }) {
  return (
    <div className="space-y-3">
      <div className="ml-auto w-fit max-w-[88%] rounded-xl bg-zinc-800 px-3.5 py-2 text-sm leading-relaxed text-zinc-200">
        <span className="sr-only">{PERSON}: </span>
        {exchange.user}
      </div>
      <div className="prose-chat min-w-0 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5 text-zinc-300">
        <span className="sr-only">Agent: </span>
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{exchange.agent}</ReactMarkdown>
      </div>
    </div>
  )
})

interface StoryLogProps {
  /** Messages shown so far. */
  shown: number
  /** Keep the newest message in view, while the conversation is played. */
  follow: boolean
}

/** The whole conversation, by session, in a box of its own. */
export default function StoryLog({ shown, follow }: StoryLogProps) {
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const box = boxRef.current
    if (!follow || !box) return
    const last = [...box.querySelectorAll<HTMLElement>('[data-exchange]')].at(-1)
    // Below the heading that stays on top.
    if (last) box.scrollTo({ top: last.offsetTop - 56 })
  }, [shown, follow])

  const first = SESSIONS.map((_, i) => SESSIONS.slice(0, i).reduce((n, s) => n + s.exchanges.length, 0))

  return (
    <div
      ref={boxRef}
      tabIndex={0}
      role="region"
      aria-label="The conversation"
      className="relative h-[26rem] overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900/40 focus-visible:outline-2 focus-visible:outline-emerald-500 lg:h-[34rem]"
    >
      {SESSIONS.map((s, i) => {
        const exchanges = s.exchanges.slice(0, Math.max(0, shown - first[i]))
        if (!exchanges.length) return null
        return (
          <section key={s.id} aria-labelledby={s.id}>
            <h3
              id={s.id}
              className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-200"
            >
              {s.title}
              <span className="ml-2 font-normal text-zinc-400">
                Session {i + 1}, {DAY.format(new Date(s.date))}
              </span>
            </h3>
            <div className="space-y-5 p-4">
              {exchanges.map((e, n) => (
                <div key={n} data-exchange>
                  <Said exchange={e} />
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
