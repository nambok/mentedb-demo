/** The public files of the agent files demo, each with tasks its rules speak to. */
export interface AgentFile {
  id: 'codex' | 'kiali' | 'temporal'
  name: string
  about: string
  tasks: string[]
}

export const AGENT_FILES: AgentFile[] = [
  {
    id: 'codex',
    name: 'OpenAI codex',
    about: 'The AGENTS.md of openai/codex, 22 KB, about 5,600 tokens.',
    tasks: [
      'How do I run the tests for a change inside codex-rs?',
      'Write a commit message for a fix that stops a crash when the TUI resizes',
      'Add a new subcommand flag and tell me what to update',
    ],
  },
  {
    id: 'kiali',
    name: 'Kiali',
    about: 'The AGENTS.md of kiali/kiali, 70 KB, about 17,500 tokens.',
    tasks: [
      'What should I run before finishing a Go change?',
      'Add a Refresh button to the toolbar component',
      'Write a table cell that shows the workload health label',
    ],
  },
  {
    id: 'temporal',
    name: 'Temporal',
    about: 'The AGENTS.md of temporalio/temporal, 8 KB, about 2,100 tokens.',
    tasks: [
      'What is the process for adding a new proto field?',
      'Write a unit test for a new history service helper',
      'Draft a PR description for a matching engine fix',
    ],
  },
]
