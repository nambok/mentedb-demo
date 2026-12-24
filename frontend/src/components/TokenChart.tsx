import { useEffect, useRef, useState } from 'react'
import type { Point } from '../lib/longRecord'

const HEIGHT = 260
const TOP = 26
const BOTTOM = 40
const LEFT = 46
const RIGHT = 14

const WITHOUT = '#a1a1aa'
const WITH = '#34d399'

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const full = new Intl.NumberFormat('en-US')

/** A round step that gives about four lines. */
function stepFor(max: number): number {
  const rough = max / 4
  const unit = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10].map((f) => f * unit).find((s) => s >= rough) ?? 10 * unit
}

interface TokenChartProps {
  points: Point[]
  /** Messages shown so far; the axes stay as they are for all of them. */
  shown: number
  measured: boolean
  label: string
}

export default function TokenChart({ points, shown, measured, label }: TokenChartProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const max = Math.max(...points.map((p) => Math.max(p.without, p.with ?? 0)))
  const step = stepFor(max)
  const top = Math.ceil(max / step) * step
  const x = (i: number) => LEFT + (i / (points.length - 1)) * (width - LEFT - RIGHT)
  const y = (v: number) => HEIGHT - BOTTOM - (v / top) * (HEIGHT - TOP - BOTTOM)

  const visible = points.slice(0, shown)
  const path = (pick: (p: Point) => number | null) =>
    visible
      .map((p, i) => ({ i, v: pick(p) }))
      .filter((d): d is { i: number; v: number } => d.v !== null)
      .map((d, n) => `${n ? 'L' : 'M'}${x(d.i).toFixed(1)},${y(d.v).toFixed(1)}`)
      .join('')

  const at = hover !== null && hover < shown ? hover : shown - 1
  const point = points[at]
  const starts = points.flatMap((p, i) => (i === 0 || points[i - 1].session !== p.session ? [i] : []))

  return (
    <div ref={boxRef} className="relative">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={label}
        className="block max-w-full touch-pan-y"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const i = Math.round(((e.clientX - box.left - LEFT) / (width - LEFT - RIGHT)) * (points.length - 1))
          setHover(Math.min(Math.max(i, 0), shown - 1))
        }}
        onPointerLeave={() => setHover(null)}
      >
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} stroke="#27272a" />
            <text x={LEFT - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#a1a1aa">
              {compact.format(v)}
            </text>
          </g>
        ))}
        {starts.map((i, n) => (
          <g key={i}>
            <line x1={x(i)} x2={x(i)} y1={HEIGHT - BOTTOM} y2={HEIGHT - BOTTOM + 5} stroke="#52525b" />
            {(width > 420 || n % 2 === 0) && (
              <text x={x(i)} y={HEIGHT - BOTTOM + 18} textAnchor="middle" fontSize="11" fill="#a1a1aa">
                {n + 1}
              </text>
            )}
          </g>
        ))}
        <text x={(LEFT + width - RIGHT) / 2} y={HEIGHT - 4} textAnchor="middle" fontSize="11" fill="#a1a1aa">
          Session
        </text>

        <path d={path((p) => p.without)} fill="none" stroke={WITHOUT} strokeWidth="2" strokeLinejoin="round" />
        <path d={path((p) => p.with)} fill="none" stroke={WITH} strokeWidth="2" strokeLinejoin="round" />

        {point && (
          <>
            {hover !== null && (
              <line x1={x(at)} x2={x(at)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="#52525b" />
            )}
            <circle cx={x(at)} cy={y(point.without)} r="4.5" fill={WITHOUT} stroke="#18181b" strokeWidth="2" />
            {point.with !== null && (
              <circle cx={x(at)} cy={y(point.with)} r="4.5" fill={WITH} stroke="#18181b" strokeWidth="2" />
            )}
          </>
        )}
      </svg>
      {hover !== null && point && (
        <div
          className="pointer-events-none absolute top-7 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-300 shadow-lg"
          style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}
        >
          <div className="font-medium text-zinc-100">
            Message {at + 1}, session {point.session + 1}
          </div>
          <div className="mt-1 tabular-nums">
            {full.format(point.without)} without{measured ? '' : ', estimated'}
          </div>
          {point.with !== null && (
            <div className="tabular-nums">
              {full.format(point.with)} with{measured ? '' : ', estimated'}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
