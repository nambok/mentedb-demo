import { useEffect, useMemo, useState } from 'react'
import { longRecord } from '../lib/api'
import type { ConversationRecord } from '../lib/longPrompt'
import { conversationGrowth } from '../lib/longRecord'
import TokenChart from './TokenChart'
import { NUM } from '../lib/format'

/** The chart of the long conversation demo, with the numbers it recorded. */
export default function LongPreview() {
  const [record, setRecord] = useState<ConversationRecord | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    // Without the record the chart still shows the side that needs none.
    longRecord(controller.signal).then(setRecord, () => {})
    return () => controller.abort()
  }, [])
  const growth = useMemo(() => conversationGrowth(record), [record])
  const shown = record?.exchanges.length || growth.points.length
  const last = growth.points[shown - 1]
  return (
    <div>
      <dl className="flex gap-10">
        <div>
          <dt className="text-sm text-zinc-400">Without MenteDB</dt>
          <dd className="text-2xl font-semibold tabular-nums">{NUM.format(last.without)}</dd>
        </div>
        {last.with !== null && (
          <div>
            <dt className="text-sm text-emerald-300">With MenteDB</dt>
            <dd className="text-2xl font-semibold tabular-nums">{NUM.format(last.with)}</dd>
          </div>
        )}
      </dl>
      <p className="mt-1 text-sm text-zinc-400">
        Tokens sent with message {shown} of {growth.points.length}
      </p>
      <div className="mt-3">
        <TokenChart points={growth.points} shown={shown} measured={growth.measured} label="Tokens sent with each message, with and without MenteDB" />
      </div>
    </div>
  )
}
