// What the checks share: calls to the demo, one after the other and not too fast.
const BASE = process.env.DEMO_URL ?? 'https://demo.mentedb.com'
const PAUSE_MS = 1500

export const wait = (ms) => new Promise((done) => setTimeout(done, ms))

let calls = 0
export const callsMade = () => calls

export async function call(path, body) {
  await wait(PAUSE_MS)
  calls++
  const started = Date.now()
  try {
    const res = await fetch(BASE + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, status: res.status, seconds: (Date.now() - started) / 1000, ...data }
  } catch (err) {
    return { ok: false, status: 0, seconds: 0, error: String(err) }
  }
}

export const oneLine = (text, most = 160) => {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim()
  return line.length > most ? `${line.slice(0, most - 3)}...` : line
}

export function report({ question, expected, answer, more = [] }) {
  console.log(`\nQuestion  ${question}`)
  if (expected) console.log(`Expected  ${expected}`)
  console.log(`Answer    ${oneLine(answer, 900)}`)
  for (const line of more) console.log(`          ${line}`)
}
