import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

// What all demos share, so they read as one product.

export const PRIMARY =
  'shrink-0 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-medium text-zinc-950 transition-colors enabled:cursor-pointer enabled:hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40'
export const SECONDARY =
  'shrink-0 rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 transition-colors enabled:cursor-pointer enabled:hover:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-40'
export const FIELD =
  'w-full min-w-0 rounded-xl border border-zinc-700 bg-zinc-950/80 px-3.5 py-2.5 text-base text-zinc-200 placeholder-zinc-500 focus:border-emerald-500/60 focus:outline-none sm:text-sm'
export const LINK = 'cursor-pointer text-emerald-300 underline underline-offset-2 hover:text-emerald-200'
export const CARD = 'rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 sm:p-5'

export function Page({
  title,
  children,
  about,
  aside,
  wide,
}: {
  title: string
  about: ReactNode
  /** Beside the title, for example a button that starts over. */
  aside?: ReactNode
  /** Takes most of a large screen, for a page with much to lay out. */
  wide?: boolean
  children: ReactNode
}) {
  const width = `mx-auto px-4 ${wide ? 'max-w-[1880px] sm:px-8' : 'max-w-6xl 2xl:max-w-[1440px]'}`
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className={`${width} flex items-center justify-between py-6`}>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-zinc-200"
        >
          <ArrowLeft size={15} aria-hidden /> All demos
        </Link>
        <a href="https://mentedb.com" className="text-sm font-semibold text-zinc-300 hover:text-emerald-400">
          MenteDB
        </a>
      </header>
      <main className={`${width} pb-24 pt-2`}>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="max-w-3xl">
            <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
            <p className="mt-3 text-zinc-400">{about}</p>
          </div>
          {aside}
        </div>
        {children}
      </main>
    </div>
  )
}

/** One of a few, in a row. */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string
  options: Array<{ id: T; name: string }>
  value: T | null
  onChange: (id: T) => void
  disabled?: boolean
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap rounded-lg border border-zinc-800 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          disabled={disabled}
          aria-pressed={value === o.id}
          className={`rounded-md px-3 py-1.5 text-sm transition-colors enabled:cursor-pointer disabled:cursor-not-allowed ${
            value === o.id ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {o.name}
        </button>
      ))}
    </div>
  )
}

/** Something to say or ask, ready to press. */
export function Suggestion({
  children,
  onClick,
  disabled,
  chosen,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  chosen?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={chosen}
      className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
        chosen
          ? 'border-emerald-500/50 bg-emerald-500/10 text-zinc-100'
          : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 enabled:hover:border-zinc-600'
      }`}
    >
      {children}
    </button>
  )
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-chat min-w-0 overflow-x-auto text-zinc-200 [overflow-wrap:anywhere]">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  )
}

/** An answer of one side of a comparison. */
export function AnswerCard({
  title,
  sent,
  memory,
  children,
}: {
  title: string
  /** What the model got to work with. */
  sent: ReactNode
  /** The side with MenteDB. */
  memory?: boolean
  children: ReactNode
}) {
  return (
    <section
      aria-label={title}
      className={`flex min-w-0 flex-col rounded-2xl border p-4 sm:p-5 ${
        memory ? 'border-emerald-500/30 bg-emerald-500/[0.04]' : 'border-zinc-800 bg-zinc-900/50'
      }`}
    >
      <h3 className="font-semibold text-zinc-100">{title}</h3>
      <p className="text-xs text-zinc-400">{sent}</p>
      {children}
    </section>
  )
}

export function Figures({ items }: { items: Array<[name: string, value: ReactNode]> }) {
  return (
    <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-3 sm:gap-x-8">
      {items.map(([name, value]) => (
        <div key={name}>
          <dt className="text-xs text-zinc-400">{name}</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-100 sm:text-xl">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Lines where an answer will be. */
export function AnswerToCome({ label }: { label: string }) {
  return (
    <div className="mt-4">
      <p className="sr-only">{label}</p>
      <div aria-hidden className="space-y-3 motion-safe:animate-pulse">
        {['w-full', 'w-11/12', 'w-4/5', 'w-2/3'].map((w) => (
          <div key={w} className={`h-3 rounded bg-zinc-800 ${w}`} />
        ))}
      </div>
    </div>
  )
}

export function Failed({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <p role="alert" className="mt-4 text-sm text-red-300">
      {children}{' '}
      {retry && (
        <button onClick={retry} className="cursor-pointer underline underline-offset-2 hover:text-red-200">
          Retry
        </button>
      )}
    </p>
  )
}

/** The old value and the one that holds now. */
export function Change({ before, now }: { before: string; now: string }) {
  return (
    <dl className="text-sm leading-relaxed">
      <div className="flex gap-3">
        <dt className="w-12 shrink-0 text-zinc-400">Before</dt>
        <dd className="min-w-0 break-words text-zinc-400 line-through decoration-amber-400/70">{before}</dd>
      </div>
      <div className="mt-1 flex gap-3">
        <dt className="w-12 shrink-0 text-amber-300">Now</dt>
        <dd className="min-w-0 break-words text-zinc-100">{now}</dd>
      </div>
    </dl>
  )
}
