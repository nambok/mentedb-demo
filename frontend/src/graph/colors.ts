/** The colour of each kind of memory, the same hues the other demos use. */
const COLORS: Record<string, string> = {
  semantic: '#60a5fa',
  episodic: '#c084fc',
  procedural: '#22d3ee',
  anti_pattern: '#fbbf24',
  correction: '#fb7185',
  reasoning: '#34d399',
}

export const typeColor = (type: string) => COLORS[type] ?? '#a1a1aa'
