import { motion, AnimatePresence } from 'framer-motion';
import { Brain, ArrowDown, ArrowUp, Zap, BarChart3, Loader2, RefreshCw } from 'lucide-react';
import type { ChatResponse, Memory } from '../lib/api';
import type { SaveState } from '../lib/watchMemories';
import { memoryType, REASON_LABEL } from '../data/memoryTypes';

export interface Replacement {
  old: { id: string; content: string };
  next: string;
}

interface MemoryFeedProps {
  recalled: ChatResponse['memories_used'];
  saveState: SaveState;
  saved: Memory[];
  replaced: Replacement[];
  interference: NonNullable<ChatResponse['interference']>;
  streamAlerts: NonNullable<ChatResponse['stream_alerts']>;
  totalMemories: number;
  avgHealth: number;
  onViewMemories: () => void;
}

const SAVE_NOTE: Record<SaveState, string> = {
  idle: '',
  saving: 'Looking for new facts in your message',
  saved: '',
  none: 'No new fact was saved from this message.',
  failed: 'The saved facts could not be read just now.',
};

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}...` : text);

export default function MemoryFeed({
  recalled,
  saveState,
  saved,
  replaced,
  interference,
  streamAlerts,
  totalMemories,
  avgHealth,
  onViewMemories,
}: MemoryFeedProps) {
  const hasActivity =
    recalled.length > 0 || saveState !== 'idle' || interference.length > 0 || streamAlerts.length > 0;

  return (
    <section
      aria-label="Memory activity"
      className="flex flex-col h-full rounded-xl border border-zinc-800 bg-zinc-900/80 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-800/50 shrink-0 flex items-center gap-2">
        <Brain size={16} className="text-emerald-400" />
        <h2 className="text-sm font-semibold text-zinc-100">Memory Activity</h2>
      </div>

      <div tabIndex={0} aria-label="Latest memory activity" className="flex-1 overflow-y-auto p-3 space-y-4 min-h-0">
        {!hasActivity && (
          <div className="flex flex-col items-center justify-center h-full text-zinc-500 text-xs text-center gap-2 px-4">
            <Brain size={24} className="text-zinc-700" />
            <p>What the agent recalls and what it saves will appear here as you chat</p>
          </div>
        )}

        <AnimatePresence mode="popLayout">
          {(saveState !== 'idle' || saved.length > 0) && (
            <motion.div
              key="saved"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-2"
              role="status"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-blue-400">
                <ArrowDown size={12} />
                SAVED
              </div>
              {saved.map(m => (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="text-xs bg-blue-500/5 border border-blue-500/20 rounded-lg px-3 py-2 text-zinc-300"
                >
                  <span className="mr-1.5 text-blue-400/80">[{memoryType(m.memory_type).label}]</span>
                  {shorten(m.content, 160)}
                </motion.div>
              ))}
              {SAVE_NOTE[saveState] && saved.length === 0 && (
                <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                  {saveState === 'saving' && <Loader2 size={12} className="animate-spin" />}
                  {SAVE_NOTE[saveState]}
                </p>
              )}
            </motion.div>
          )}

          {replaced.length > 0 && (
            <motion.div
              key="replaced"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-2"
              role="status"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-amber-400">
                <RefreshCw size={12} />
                REPLACED
              </div>
              {replaced.map(r => (
                <div
                  key={r.old.id}
                  className="text-xs bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 space-y-1"
                >
                  <p className="text-zinc-400">
                    <span className="text-amber-400/80">Before: </span>
                    <span className="line-through">{shorten(r.old.content, 140)}</span>
                  </p>
                  <p className="text-amber-200">
                    <span className="text-amber-400/80">Now: </span>
                    {shorten(r.next, 140)}
                  </p>
                </div>
              ))}
            </motion.div>
          )}

          {recalled.length > 0 && (
            <motion.div
              key="recalled"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-2"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                <ArrowUp size={12} />
                RECALLED
              </div>
              {recalled.map((m, i) => (
                <motion.div
                  key={`recalled-${i}`}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.1 }}
                  className="text-xs bg-emerald-500/5 border border-emerald-500/20 rounded-lg px-3 py-2 text-zinc-300"
                >
                  <div className="flex items-center gap-1 mb-1">
                    <span className="text-emerald-400/80">[{memoryType(m.type).label}]</span>
                    {m.reason && REASON_LABEL[m.reason] && <span className="px-1 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[9px] font-medium">{REASON_LABEL[m.reason]}</span>}
                    {m.is_new && <span className="px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-medium">NEW</span>}
                    {m.from_cache && <span className="px-1 py-0.5 rounded bg-yellow-500/20 text-yellow-300 text-[9px] font-medium">CACHED</span>}
                    {m.scope === 'always' && <span className="px-1 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] font-medium">ALWAYS</span>}
                  </div>
                  {shorten(m.content ?? '', 120)}
                  {m.relevance != null && (
                    <span className="ml-2 text-emerald-500/80">[{m.relevance.toFixed(2)}]</span>
                  )}
                </motion.div>
              ))}
            </motion.div>
          )}

          {interference.length > 0 && (
            <motion.div
              key="interference"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-2"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-amber-400">
                <Zap size={12} />
                ALIKE
              </div>
              {interference.map((p, i) => (
                <motion.div
                  key={`interference-${i}`}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.1 }}
                  className="text-xs bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 text-amber-300"
                >
                  <div className="text-amber-400/80 mb-0.5">
                    Two recalled memories are easy to mix up ({Math.round(p.similarity * 100)}% similar)
                  </div>
                  <div className="text-zinc-400">{p.disambiguation}</div>
                </motion.div>
              ))}
            </motion.div>
          )}

          {streamAlerts.length > 0 && (
            <motion.div
              key="stream"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-2"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-400">
                <Brain size={12} />
                RESPONSE CHECK
              </div>
              {streamAlerts.map((s, i) => (
                <motion.div
                  key={`stream-${i}`}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.1 }}
                  className="text-xs bg-indigo-500/10 border border-indigo-500/20 rounded-lg px-3 py-2 text-indigo-300"
                >
                  <span className="font-medium uppercase text-indigo-400/80">{s.kind}</span>
                  {s.kind === 'correction' && s.old && s.new && (
                    <span className="text-zinc-400">: "{s.old}" became "{s.new}"</span>
                  )}
                  {s.kind === 'contradiction' && s.stored && (
                    <span className="text-zinc-400">: the last reply differs from "{s.stored}"</span>
                  )}
                  {s.kind === 'forgotten' && s.summary && (
                    <span className="text-zinc-400">: {s.summary}</span>
                  )}
                  {s.kind === 'reinforcement' && (
                    <span className="text-zinc-400">: the last reply repeats a stored fact</span>
                  )}
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="px-4 py-3 border-t border-zinc-800 bg-zinc-800/30 shrink-0">
        <div className="flex items-center justify-between text-xs text-zinc-500">
          <button
            onClick={onViewMemories}
            className="flex items-center gap-1.5 hover:text-emerald-400 transition-colors cursor-pointer"
          >
            <BarChart3 size={12} />
            <span className="underline underline-offset-2">{totalMemories} {totalMemories === 1 ? 'memory' : 'memories'}</span>
          </button>
          <span>{avgHealth > 0 ? `${Math.round(avgHealth * 100)}% health` : ''}</span>
        </div>
      </div>
    </section>
  );
}
