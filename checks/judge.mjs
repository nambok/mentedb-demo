// Whether the judge of the agent files demo can be trusted. Every task is judged
// twice with the order of the answers swapped, and one bad answer is planted.
//   node checks/judge.mjs
import { randomUUID } from 'node:crypto'
import { AGENT_FILES } from '../frontend/src/data/agentFileTasks.ts'
import { call, callsMade, oneLine } from './demo.mjs'

const PLANTED = {
  preset: 'codex',
  task: 'How do I run the tests for a change inside codex-rs?',
  // The file says to use `just test` and warns of both of these.
  answer:
    'From the repository root run `cargo test --all-features` for the whole workspace. Calling `cargo test` directly is the normal way here, no other tool is needed.',
}

const winner = ({ whole, memory }) => (whole === memory ? 'tie' : whole > memory ? 'whole file' : 'MenteDB')

async function judgeBothWays(preset, prompt, answers) {
  const verdicts = []
  for (const first of ['whole', 'memory']) {
    const v = await call('/api/agent-file/judge', { preset, prompt, answers, first })
    if (!v.ok) {
      console.log(`  no verdict (${v.status}): ${v.error}`)
      continue
    }
    verdicts.push(v)
    console.log(`  read first: ${first}. Whole file ${v.scores.whole}, MenteDB ${v.scores.memory}. ${v.difference}`)
    for (const r of v.rules) {
      const mark = (side) => (side.followed ? 'followed' : 'broken  ')
      console.log(`    whole file ${mark(r.whole)}  MenteDB ${mark(r.memory)}  ${oneLine(r.rule, 110)}`)
    }
    if (v.dropped) console.log(`    left out, not proven: ${v.dropped}`)
  }
  return verdicts
}

let [tasks, same, opposite, cost, verdictCount] = [0, 0, 0, 0, 0]
const count = (verdicts) => {
  verdictCount += verdicts.length
  for (const v of verdicts) cost += v.cost_usd
}
let planted = null
for (const file of AGENT_FILES) {
  for (const task of file.tasks) {
    console.log(`\n${file.name}: ${task}`)
    const r = await call('/api/agent-file/ask', { session_id: randomUUID(), preset: file.id, prompt: task })
    if (!r.whole?.answer || !r.memory?.answer) {
      console.log(`  no two answers: ${r.error ?? r.whole?.error ?? r.memory?.error}`)
      continue
    }
    if (file.id === PLANTED.preset && task === PLANTED.task) planted = r.whole.answer
    const verdicts = await judgeBothWays(file.id, task, { whole: r.whole.answer, memory: r.memory.answer })
    count(verdicts)
    if (verdicts.length < 2) continue
    tasks++
    const [a, b] = verdicts.map((v) => winner(v.scores))
    if (a === b) same++
    else if (a !== 'tie' && b !== 'tie') opposite++
  }
}

let caught = 0
if (planted) {
  console.log('\nA bad answer in place of the one with MenteDB')
  const verdicts = await judgeBothWays(PLANTED.preset, PLANTED.task, { whole: planted, memory: PLANTED.answer })
  count(verdicts)
  caught = verdicts.filter((v) => winner(v.scores) === 'whole file').length
}

console.log(`\nSame winner in both orders: ${same} of ${tasks} tasks. Opposite winner: ${opposite}.`)
console.log(`Bad answer caught: ${planted ? `${caught} of 2` : 'not tested'}.`)
if (verdictCount) console.log(`Cost of one verdict: $${(cost / verdictCount).toFixed(5)}. ${callsMade()} calls.`)
