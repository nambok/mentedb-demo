import { getMemories, type Memory } from './api';

// The answer comes first and facts are saved behind it, usually within a few
// seconds. These are the waits between looks, about 20 seconds in all.
const WAITS = [2000, 2500, 3000, 4000, 4000, 4500];
// What a new fact replaced is recorded a moment after the fact itself.
const LAST_LOOK = 3000;

export type SaveState = 'idle' | 'saving' | 'saved' | 'none' | 'failed';

export interface MemoryChange {
  memories: Memory[];
  added: Memory[];
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal.aborted) return stop();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });
}

/** Look for facts that were not known before, until one `counts` or the time is
 *  up. Throws an AbortError when `signal` is aborted. */
export async function watchMemories({
  sessionId,
  known,
  signal,
  onChange,
  counts = () => true,
}: {
  sessionId: string;
  known: Memory[];
  signal: AbortSignal;
  onChange: (change: MemoryChange) => void;
  counts?: (memory: Memory) => boolean;
}): Promise<'saved' | 'none' | 'failed'> {
  const knownIds = new Set(known.map(m => m.id));
  const after = known.reduce((newest, m) => Math.max(newest, m.created_at), 0);

  const look = async (): Promise<boolean | null> => {
    try {
      const memories = await getMemories(sessionId, { after, signal });
      signal.throwIfAborted();
      const added = memories.filter(m => !knownIds.has(m.id));
      onChange({ memories, added });
      return added.some(counts);
    } catch (err) {
      if (signal.aborted) throw err;
      return null;
    }
  };

  let read = false;
  for (const ms of WAITS) {
    await pause(ms, signal);
    const found = await look();
    if (found !== null) read = true;
    if (found) {
      await pause(LAST_LOOK, signal);
      await look();
      return 'saved';
    }
  }
  return read ? 'none' : 'failed';
}
