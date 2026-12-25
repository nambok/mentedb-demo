import { Suspense, lazy, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { loadSoon, type DEMOS } from './load'
import { Change } from '../components/ui'

// It brings the text of the whole conversation, so it loads after the page.
const LongPreview = lazy(() => import('../components/LongPreview'))

const width = 'mx-auto max-w-6xl px-4 2xl:max-w-[1440px]'
const card =
  'group flex min-w-0 flex-col rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 transition-colors hover:border-emerald-500/50 sm:p-6'

/** The MenteDB mark: three linked nodes, same as on mentedb.com. */
function Logo() {
  return (
    <svg width={22} height={22} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path d="M16 6 8 22h16Z" stroke="#34d399" strokeWidth="2" strokeLinejoin="round" />
      {[[16, 6], [8, 22], [24, 22]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="2.5" fill="#0a0a0a" stroke="#34d399" strokeWidth="2" />
      ))}
    </svg>
  )
}

function Title({ children, big }: { children: string; big?: boolean }) {
  return (
    <h2 className={`font-semibold text-zinc-100 transition-colors group-hover:text-emerald-300 ${big ? 'text-2xl' : 'text-lg'}`}>
      {children}
    </h2>
  )
}

/** What two sides said or took, one under the other. */
function Both({ about, rows }: { about: string; rows: Array<[who: string, what: string, memory?: boolean]> }) {
  return (
    <>
      <p className="text-sm text-zinc-400">{about}</p>
      <dl className="mt-2 space-y-2 text-sm">
        {rows.map(([who, what, memory]) => (
          <div key={who + what}>
            <dt className={memory ? 'text-emerald-300' : 'text-zinc-400'}>{who}</dt>
            <dd className="text-zinc-100">{what}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

function Demo({ to, title, text, children }: { to: keyof typeof DEMOS; title: string; text: string; children: ReactNode }) {
  return (
    <Link to={to} className={card} {...loadSoon(to)}>
      <Title>{title}</Title>
      <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{text}</p>
      <div className="mt-5 border-t border-zinc-800 pt-4">{children}</div>
    </Link>
  )
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className={`${width} flex items-center justify-between py-6`}>
        <a href="https://mentedb.com" className="flex items-center gap-2 text-sm font-semibold hover:text-emerald-400">
          <Logo /> MenteDB
        </a>
        <a
          href="https://github.com/nambok/mentedb"
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-zinc-400 transition-colors hover:text-zinc-200"
        >
          Source code
        </a>
      </header>

      <main className={`${width} pb-24 pt-2`}>
        <h1 className="text-3xl font-bold tracking-tight">Watch an AI actually remember</h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          MenteDB is an open source memory for AI agents. These five demos run on the real engine, live, and need no account.
        </p>

        <Link to="/long-conversation" {...loadSoon('/long-conversation')} className={`${card} mt-8 lg:grid lg:grid-cols-[1fr_1.4fr] lg:gap-10`}>
          <div className="flex flex-col justify-center">
            <Title big>One long conversation</Title>
            <p className="mt-2 leading-relaxed text-zinc-400">
              Six weeks with one agent. Without a memory the whole conversation is sent again with every message, and it grows
              and grows. With MenteDB only what fits is sent. Ask anything about it and compare both answers, their tokens,
              cost and time.
            </p>
            <span className="mt-6 w-fit rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-medium text-zinc-950 transition-colors group-hover:bg-emerald-400">
              Compare the answers
            </span>
          </div>
          <div className="mt-6 min-h-[356px] min-w-0 lg:mt-0">
            <Suspense fallback={<div className="h-[356px] rounded-xl bg-zinc-900 motion-safe:animate-pulse" />}>
              <LongPreview />
            </Suspense>
          </div>
        </Link>

        <div className="mt-4 grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
          <Demo to="/chat" title="Chat with and without memory" text="The same message goes to the same model twice. Start a new conversation and see which side still knows you.">
            <Both
              about="What was the last thing I worked on?"
              rows={[
                ['Without memory', 'I don\u2019t have access to past interactions or memory of previous conversations.'],
                ['With MenteDB', 'The last thing you worked on was BiteBuddy, a food delivery app.', true],
              ]}
            />
          </Demo>
          <Demo to="/agent-files" title="Agent files" text="Give an agent a task with a real AGENTS.md, once with the whole file and once with only the rules that fit.">
            <Both
              about="How do I run the tests for a change inside codex-rs?"
              rows={[
                ['With the whole file', '5,673 input tokens. The answer: run just test.'],
                ['With MenteDB', '786 input tokens. The answer: run just test.', true],
              ]}
            />
          </Demo>
          <Demo to="/two-people" title="Two people, one agent" text="Maya and Tom talk to the same agent. Each gets their own memories back, never the other’s, and both know what is shared.">
            <Both
              about="When is Tom’s flight?"
              rows={[
                ['Asked by Maya', 'I do not know when Tom\u2019s flight is.'],
                ['Asked by Tom', 'Your flight to Oslo departs on Friday at 9 in the morning.', true],
              ]}
            />
          </Demo>
          <Demo to="/graph" title="Knowledge graph" text="Write a sentence and watch it become facts, linked to what is known. A new fact replaces the old one, and both stay in sight.">
            <Change before="TaskPilot runs on a single server in Frankfurt" now="TaskPilot moved from the server in Frankfurt to AWS in Dublin" />
          </Demo>
        </div>

        <p className="mt-10 max-w-3xl text-sm text-zinc-400">
          The answers and token counts in the cards come from runs on December 24, 2026, and the graph card shows example
          facts. Models answer a little differently each time. What you tell the demos is kept for about 3 hours.
        </p>
      </main>
    </div>
  )
}
