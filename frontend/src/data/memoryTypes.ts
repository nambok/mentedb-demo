import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, BookOpen, Brain, Lightbulb, Shield, Wrench } from 'lucide-react';

export interface MemoryTypeConfig {
  icon: LucideIcon;
  color: string;
  label: string;
}

const TYPES: Record<string, MemoryTypeConfig> = {
  semantic: { icon: Lightbulb, color: 'text-blue-400 bg-blue-400/10 border-blue-400/30', label: 'Fact' },
  episodic: { icon: BookOpen, color: 'text-purple-400 bg-purple-400/10 border-purple-400/30', label: 'Past message' },
  procedural: { icon: Wrench, color: 'text-cyan-400 bg-cyan-400/10 border-cyan-400/30', label: 'How to' },
  anti_pattern: { icon: AlertTriangle, color: 'text-amber-400 bg-amber-400/10 border-amber-400/30', label: 'To avoid' },
  correction: { icon: Shield, color: 'text-red-400 bg-red-400/10 border-red-400/30', label: 'Correction' },
  reasoning: { icon: Brain, color: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/30', label: 'Reasoning' },
};

const OTHER: MemoryTypeConfig = {
  icon: Brain,
  color: 'text-zinc-400 bg-zinc-400/10 border-zinc-400/30',
  label: 'Memory',
};

/** Why the engine sent a memory, for the reasons that say something to a
 *  visitor. */
export const REASON_LABEL: Record<string, string> = {
  last_work: 'Last work',
  about_user: 'About you',
};

export function memoryType(type: string): MemoryTypeConfig {
  return TYPES[type] ?? OTHER;
}
