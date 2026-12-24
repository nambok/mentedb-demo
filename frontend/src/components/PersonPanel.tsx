import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Send } from 'lucide-react';
import type { Memory, ReceivedMemory } from '../lib/api';
import { memoryType } from '../data/memoryTypes';
import { PEOPLE, type PersonScript, type StepKind } from '../data/twoPeople';

export interface Turn {
  message: string;
  answer?: string;
  error?: string;
  memories: ReceivedMemory[];
}

/** Whether a fact has been told, and whether it can be asked about. `late` is
 *  told but not seen in memory in time: the visitor may go on anyway. */
export type Told = 'no' | 'saving' | 'saved' | 'late';

const canAsk = (told: Told) => told === 'saved' || told === 'late';

function OwnerChip({ memory }: { memory: ReceivedMemory }) {
  const { owner } = memory;
  const look =
    owner === 'shared'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : owner
        ? `${PEOPLE[owner].tone.border} ${PEOPLE[owner].tone.soft} ${PEOPLE[owner].tone.text}`
        : 'border-zinc-700 bg-zinc-800 text-zinc-300';
  const label =
    owner === 'shared' ? 'Shared' : owner ? `Only ${PEOPLE[owner].name}` : memoryType(memory.type).label;
  return (
    <span className={`mr-2 rounded-full border px-2 py-0.5 text-[10px] font-medium ${look}`}>{label}</span>
  );
}

interface PersonPanelProps {
  person: PersonScript;
  turns: Turn[];
  busy: boolean;
  told: Told;
  otherTold: Told;
  shared: Told;
  saved: Memory[];
  onSend: (message: string, kind?: StepKind) => void;
}

export default function PersonPanel({
  person,
  turns,
  busy,
  told,
  otherTold,
  shared,
  saved,
  onSend,
}: PersonPanelProps) {
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const otherName = PEOPLE[person.other].name;
  const last = turns[turns.length - 1];

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [turns]);

  /** Why a step cannot be used yet, empty when it can. */
  const waitsFor = (kind: StepKind): string => {
    if (kind === 'tell') return '';
    const [state, first] =
      kind === 'own'
        ? [told, 'Tell the agent first']
        : kind === 'other'
          ? [otherTold, `${otherName} has to tell the agent first`]
          : [shared, 'Save the fact for both first'];
    if (canAsk(state)) return '';
    return state === 'saving' ? 'Waiting until it is saved' : first;
  };

  return (
    <section
      aria-labelledby={`${person.id}-title`}
      className={`flex min-w-0 flex-col rounded-2xl border ${person.tone.border} bg-zinc-900/50 p-4 sm:p-5`}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${person.tone.avatar}`}
        >
          {person.name[0]}
        </span>
        <div>
          <h2 id={`${person.id}-title`} className="font-semibold text-zinc-100">
            {person.name}
          </h2>
          <p className="text-xs text-zinc-400">Same agent, a user_id of {person.name}&apos;s own</p>
        </div>
      </div>

      <ol className="mt-4 grid gap-2">
        {person.steps.map((step, i) => {
          const wait = waitsFor(step.kind);
          const done = step.kind === 'tell' && told !== 'no';
          const waitId = `${person.id}-${step.kind}-wait`;
          return (
            <li key={step.kind}>
              <button
                onClick={() => onSend(step.message, step.kind)}
                disabled={busy || done || wait !== ''}
                aria-describedby={wait ? waitId : undefined}
                className="flex w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-left transition-colors enabled:cursor-pointer enabled:hover:border-zinc-600 disabled:cursor-not-allowed"
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold ${
                    done ? 'border-emerald-500/50 text-emerald-400' : 'border-zinc-700 text-zinc-400'
                  }`}
                >
                  {done ? <Check size={11} aria-label="Done" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] text-zinc-400">
                    {step.label}
                    {wait && (
                      <span id={waitId} className="text-amber-300/90">
                        . {wait}
                      </span>
                    )}
                  </span>
                  <span className={`block text-sm ${wait || done ? 'text-zinc-500' : 'text-zinc-200'}`}>
                    {step.message}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div role="status" className="mt-3 min-h-5 text-xs">
        {told === 'saving' && (
          <span className="flex items-center gap-1.5 text-zinc-400">
            <Loader2 size={12} className="animate-spin" aria-hidden /> Saving what {person.name} said
          </span>
        )}
        {told === 'late' && (
          <span className="text-amber-300">
            Saving takes longer than usual. You can go on, but the agent may not have it yet.
          </span>
        )}
        {told === 'saved' && saved.length > 0 && (
          <span className={person.tone.text}>
            Saved for {person.name} only:{' '}
            <span className="text-zinc-300">{saved.map(m => m.content).join('; ')}</span>
          </span>
        )}
      </div>

      <div
        ref={logRef}
        role="log"
        aria-label={`Conversation with ${person.name}`}
        aria-busy={busy}
        tabIndex={0}
        className="mt-3 h-64 space-y-3 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
      >
        {turns.length === 0 && (
          <p className="flex h-full items-center justify-center text-center text-sm text-zinc-500">
            Press a step above, or write as {person.name}
          </p>
        )}
        {turns.map((turn, i) => (
          <div key={i} className="space-y-2">
            <p
              className={`ml-auto w-fit max-w-[85%] rounded-xl px-3 py-2 text-sm break-words ${person.tone.soft} text-zinc-100`}
            >
              <span className="sr-only">{person.name}: </span>
              {turn.message}
            </p>
            {turn.answer !== undefined && (
              <p className="w-fit max-w-[85%] rounded-xl bg-zinc-800/80 px-3 py-2 text-sm break-words whitespace-pre-wrap text-zinc-200">
                <span className="sr-only">Agent: </span>
                {turn.answer || 'The agent gave no answer.'}
              </p>
            )}
            {turn.error && (
              <p
                role="alert"
                className="w-fit max-w-[85%] rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300"
              >
                {turn.error}
              </p>
            )}
            {turn.answer === undefined && !turn.error && (
              <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Loader2 size={12} className="animate-spin" aria-hidden /> The agent is answering
              </p>
            )}
          </div>
        ))}
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={e => {
          e.preventDefault();
          if (busy || text.trim().length < 2) return;
          onSend(text.trim());
          setText('');
        }}
      >
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          maxLength={400}
          aria-label={`Write as ${person.name}`}
          placeholder={`Write as ${person.name}`}
          className={`min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950/80 px-3 py-2 text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none ${person.tone.focus}`}
        />
        <button
          type="submit"
          disabled={busy || text.trim().length < 2}
          aria-label={`Send as ${person.name}`}
          className="shrink-0 cursor-pointer rounded-xl bg-emerald-500 px-4 text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send size={15} />
        </button>
      </form>

      <div className="mt-4 border-t border-zinc-800 pt-4">
        <h3 className="text-xs font-semibold text-emerald-400">Memories the agent received</h3>
        {last?.answer !== undefined ? (
          <>
            <p className="mt-1 text-xs break-words text-zinc-400">For the message: {last.message}</p>
            {last.memories.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">None.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {last.memories.map((m, i) => (
                  <li
                    key={m.id ?? i}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-sm break-words text-zinc-300"
                  >
                    <OwnerChip memory={m} />
                    {m.content}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="mt-1 text-xs text-zinc-500">
            {busy ? 'Waiting for the answer' : 'They are listed here for the latest answer.'}
          </p>
        )}
      </div>
    </section>
  );
}
