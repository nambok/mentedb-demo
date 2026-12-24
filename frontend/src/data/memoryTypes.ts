/** The kinds of memory, in a visitor's words. One colour each, on every page. */
const TYPES: Record<string, { label: string; color: string }> = {
  semantic: { label: 'Fact', color: '#60a5fa' },
  episodic: { label: 'Past message', color: '#c084fc' },
  procedural: { label: 'How to', color: '#22d3ee' },
  anti_pattern: { label: 'To avoid', color: '#fbbf24' },
  correction: { label: 'Correction', color: '#fb7185' },
  reasoning: { label: 'Reasoning', color: '#34d399' },
}

export const memoryType = (type: string) => TYPES[type] ?? { label: 'Memory', color: '#a1a1aa' }

/** Why the engine sent a memory, for the reasons that say something to a visitor. */
export const REASON_LABEL: Record<string, string> = {
  last_work: 'latest work',
  about_user: 'about you',
}
