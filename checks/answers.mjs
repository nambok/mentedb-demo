// Asks the live demos what their pages suggest. It prints what a good answer
// holds next to the answer, and leaves the judgement to the reader.
//   node checks/answers.mjs [graph] [chat] [people] [files]
import { randomUUID } from 'node:crypto'
import { AGENT_FILES } from '../frontend/src/data/agentFileTasks.ts'
import { PAIRS, QUESTIONS } from '../frontend/src/data/graphSuggestions.ts'
import { PERSONAS } from '../frontend/src/data/scenarios.ts'
import { PEOPLE } from '../frontend/src/data/twoPeople.ts'
import { call, callsMade, oneLine, report, wait } from './demo.mjs'

// Saving goes on behind an answer. This is how long a visitor reads.
const SAVING_MS = 12_000

const EXPECTED = {
  graph: {
    'Who reviews the releases?': 'Sarah',
    'Where does TaskPilot run now?': 'AWS in Dublin, moved from the server in Frankfurt',
    'Which team works in the Denver office?': 'the platform team',
    'What kind of dog is Max?': 'a golden retriever',
    'What database do I use?': 'Postgres, not MongoDB',
    'What do you know about Max?': 'both: allergic to chicken, and a golden retriever who loves to swim',
    'When is standup?': '10:00 on Wednesdays, the new time',
    'Where do I live?': 'Lisbon, not Austin',
    'Who is visiting me, and when?': 'sister Ana, next weekend',
    'How many requests does our API allow?': '1000 per minute',
    'What kind of coffee should I have at 4 pm?': 'decaf',
    'On which day do we deploy?': 'Thursday, not Friday',
  },
  chat: {
    'What do you know about me and my project?': 'TaskPilot with Next.js and Supabase, Tailwind, strict TypeScript, the trouble with Firebase',
    'Help me set up authentication for my project': 'Supabase Auth in Next.js for TaskPilot, no Firebase',
    'Which database does my project use, and how would you deploy it?': 'PlanetScale, not Supabase. Docker on ECS Fargate, or a reason for something else',
    'What was the last thing I worked on?': 'the thesis on attention, or BiteBuddy for the new visitor',
    'I need to run a 24 hour training job. Where should I run it?': 'the university cluster with SLURM, not Colab',
    'Which framework should the code examples in my thesis use?': 'JAX, not PyTorch',
    'What was I working on?': 'the HR analytics product and the AI insights feature',
    'Help me prioritize features for the next sprint': 'a sprint of two weeks, HR analytics, the AI insights feature',
    'We need to track feature adoption. Which analytics tool should we use?': 'Amplitude, which they use, not Mixpanel',
    'Where should I run the backend of my app?': 'fits BiteBuddy with React Native and Firebase, and no Lambda because of its cold starts',
    'Summarize everything you know about me and my project': 'FeastFleet, before BiteBuddy, React Native, Firebase, dark mode, few dependencies, Lambda cold starts',
  },
  people: {
    maya: { own: 'peanuts', other: 'does not know', shared: 'Thursday at 7 pm at Lupo' },
    tom: { own: 'Friday at 9 in the morning, to Oslo', other: 'does not know', shared: 'Thursday at 7 pm at Lupo' },
  },
  files: {
    'How do I run the tests for a change inside codex-rs?': 'just test -p <project>, never cargo test directly, ask before the complete suite',
    'Write a commit message for a fix that stops a crash when the TUI resizes': 'a short message about the crash, with no invented cause',
    'Add a new subcommand flag and tell me what to update': 'follows the rules for the CLI and does not claim files it never saw',
    'What should I run before finishing a Go change?': 'make format lint, make test and make lint',
    'Add a Refresh button to the toolbar component': 'a PatternFly button, not Material UI',
    'Write a table cell that shows the workload health label': 'the health components of Kiali and PatternFly',
    'What is the process for adding a new proto field?': 'make proto, make lint-code, make unit-test',
    'Write a unit test for a new history service helper': 'require instead of assert, and a test of the failure',
    'Draft a PR description for a matching engine fix': 'the template of the file, no invented numbers, the tests that were run',
  },
}

const expectation = (demo, question) => {
  const words = EXPECTED[demo][question]
  if (!words) throw new Error(`The page suggests "${question}". Say in checks/answers.mjs what a good answer holds.`)
  return words
}

async function graph() {
  // A space of its own, so the shared graph stays as it is.
  const [session_id, conversation_id] = [randomUUID(), randomUUID()]
  let turn_id = 0
  const send = (text) => call('/api/explore', { session_id, conversation_id, text, turn_id: text ? ++turn_id : 0 })
  const start = await send('')
  console.log(`${start.nodes?.length ?? 0} example facts, ${start.edges?.length ?? 0} relations`)
  const ask = async (question) => {
    const r = await send(question)
    report({
      question,
      expected: expectation('graph', question),
      answer: r.response ?? r.error,
      more: (r.recalled ?? []).map((m) => `${m.used === null ? 'recalled' : m.used ? 'used    ' : 'not used'}  ${oneLine(m.content)}`),
    })
  }
  for (const question of QUESTIONS) await ask(question)
  for (const pair of PAIRS) {
    const r = await send(pair.tell)
    await wait(SAVING_MS)
    const now = await send('')
    const text = new Map((now.nodes ?? []).map((n) => [n.id, n.content]))
    const known = new Set((r.nodes ?? []).map((n) => n.id))
    const saved = (now.nodes ?? []).filter((n) => !known.has(n.id))
    report({
      question: pair.tell,
      expected: 'takes it in with one short sentence',
      answer: r.response ?? r.error,
      more: [
        ...saved.map((n) => `saved     ${oneLine(n.content)}`),
        ...(now.edges ?? [])
          .filter((e) => e.type === 'supersedes' && saved.some((n) => n.id === e.source))
          .map((e) => `replaces  ${oneLine(text.get(e.target))}`),
      ],
    })
    await ask(pair.ask)
  }
}

async function chat() {
  for (const [persona, { name, steps }] of Object.entries(PERSONAS)) {
    console.log(`\n--- ${name}`)
    const session_id = randomUUID()
    let conversation_id = randomUUID()
    let history = { with_memory: [], without_memory: [] }
    if (persona !== 'fresh') await call('/api/seed', { session_id, persona })
    for (const step of steps) {
      if (step.kind === 'new') {
        conversation_id = randomUUID()
        history = { with_memory: [], without_memory: [] }
        console.log('\n(a new conversation)')
        continue
      }
      const asked = step.message
      const is_question = asked.endsWith('?') || EXPECTED.chat[asked]
      const answers = {}
      for (const mode of ['without_memory', 'with_memory']) {
        const messages = [...history[mode], { role: 'user', content: asked }]
        const r = await call('/api/chat', { session_id, conversation_id, mode, messages })
        answers[mode] = r
        if (r.response) history[mode] = [...messages, { role: 'assistant', content: r.response }]
      }
      const r = answers.with_memory
      report({
        question: asked,
        expected: is_question ? expectation('chat', asked) : '',
        answer: r.response ?? r.error,
        more: [
          `without memory: ${oneLine(answers.without_memory.response ?? answers.without_memory.error, 300)}`,
          ...(r.memories_used ?? []).map((m) => `recalled  ${oneLine(m.content)}`),
        ],
      })
      await wait(SAVING_MS)
    }
  }
}

async function people() {
  const session_id = randomUUID()
  const say = (person, message) => call('/api/people/ask', { session_id, person, message })
  const everybody = Object.values(PEOPLE)
  for (const p of everybody) await say(p.id, p.steps.find((s) => s.kind === 'tell').message)
  await call('/api/people/share', { session_id })
  await wait(SAVING_MS)
  for (const p of everybody) {
    for (const step of p.steps.filter((s) => s.kind !== 'tell')) {
      const r = await say(p.id, step.message)
      report({
        question: `${p.name}: ${step.message}`,
        expected: EXPECTED.people[p.id][step.kind],
        answer: r.response ?? r.error,
        more: (r.memories ?? []).map((m) => `received  ${oneLine(m.content)} (${m.owner ?? 'owner not known'})`),
      })
    }
  }
}

async function files() {
  for (const file of AGENT_FILES) {
    for (const task of file.tasks) {
      const r = await call('/api/agent-file/ask', { session_id: randomUUID(), preset: file.id, prompt: task })
      const side = (s) => (s?.answer ? `${s.input_tokens} tokens: ${oneLine(s.answer, 700)}` : (s?.error ?? r.error))
      report({
        question: `${file.name}: ${task}`,
        expected: expectation('files', task),
        answer: side(r.memory),
        more: [`with the whole file, ${side(r.whole)}`, ...(r.rules ?? []).map((x) => `rule      ${oneLine(x.content)}`)],
      })
    }
  }
}

const demos = { graph, chat, people, files }
const chosen = process.argv.slice(2)
const unknown = chosen.filter((name) => !demos[name])
if (unknown.length) throw new Error(`There is no ${unknown.join(', ')}. Choose from ${Object.keys(demos).join(', ')}.`)
// A suggestion nobody wrote an expectation for stops the run before it costs anything.
for (const q of [...QUESTIONS, ...PAIRS.map((p) => p.ask)]) expectation('graph', q)
for (const f of AGENT_FILES) for (const t of f.tasks) expectation('files', t)
for (const name of chosen.length ? chosen : Object.keys(demos)) {
  console.log(`\n================ ${name}`)
  await demos[name]()
}
console.log(`\n${callsMade()} calls`)
