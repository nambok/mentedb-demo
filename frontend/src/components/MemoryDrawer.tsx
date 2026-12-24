import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { X, Brain, Tag } from 'lucide-react';
import type { Memory } from '../lib/api';
import { memoryType } from '../data/memoryTypes';

interface MemoryDrawerProps {
  open: boolean;
  onClose: () => void;
  memories: Memory[];
}

/** Tags the engine keeps for itself say nothing to a visitor. */
const shownTags = (mem: Memory) =>
  mem.tags.filter(t => !t.includes(':') && t !== mem.memory_type);

export default function MemoryDrawer({ open, onClose, memories }: MemoryDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      // The close button and the list are all there is to reach in here.
      if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === closeRef.current ? listRef : closeRef).current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [open, onClose]);

  const typeCounts = memories.reduce<Record<string, number>>((acc, m) => {
    acc[m.memory_type] = (acc[m.memory_type] || 0) + 1;
    return acc;
  }, {});

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 z-40"
          />

          {/* Drawer */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="memory-bank-title"
            className="fixed right-0 top-0 h-full w-full max-w-md bg-zinc-900 border-l border-zinc-700 z-50 flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between shrink-0">
              <div>
                <h2 id="memory-bank-title" className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                  <Brain size={18} className="text-emerald-400" />
                  Memory Bank
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  What MenteDB holds for this session: {memories.length} {memories.length === 1 ? 'memory' : 'memories'}
                </p>
              </div>
              <button
                ref={closeRef}
                onClick={onClose}
                aria-label="Close memory bank"
                className="p-1.5 rounded-lg hover:bg-zinc-800 transition-colors text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Type summary chips */}
            <div className="px-5 py-3 border-b border-zinc-800/50 flex flex-wrap gap-1.5">
              {Object.entries(typeCounts).map(([type, count]) => {
                const cfg = memoryType(type);
                return (
                  <span key={type} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium ${cfg.color}`}>
                    {cfg.label} ({count})
                  </span>
                );
              })}
            </div>

            {/* Memory list */}
            <div ref={listRef} tabIndex={0} aria-label="Memories" className="flex-1 overflow-y-auto px-5 py-3 space-y-2">
              {memories.map((mem, i) => {
                const cfg = memoryType(mem.memory_type);
                const Icon = cfg.icon;
                return (
                  <motion.div
                    key={mem.id || i}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.02 }}
                    className="rounded-lg border border-zinc-800 bg-zinc-800/40 p-3 space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <Icon size={14} className={cfg.color.split(' ')[0]} />
                      <p className="text-sm text-zinc-200 leading-relaxed flex-1">{mem.content}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${cfg.color}`}>
                        {cfg.label}
                      </span>
                      {shownTags(mem).map(tag => (
                        <span key={tag} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] text-zinc-500 bg-zinc-800 border border-zinc-700">
                          <Tag size={8} />
                          {tag}
                        </span>
                      ))}
                      {mem.health != null && (
                        <span className="text-[10px] text-zinc-500 ml-auto">
                          health: {mem.health.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </motion.div>
                );
              })}

              {memories.length === 0 && (
                <div className="text-center text-zinc-500 text-sm py-8">
                  No memories yet. Tell the agent something, or pick a persona that comes with some.
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-zinc-800 text-[11px] text-zinc-500 shrink-0">
              A persona comes with example memories, as if it had talked to the agent before. The rest was saved from your messages. Demo memories are kept for about 3 hours.
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
