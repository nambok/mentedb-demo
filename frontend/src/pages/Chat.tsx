import { useState, useEffect, useCallback, useRef } from 'react';
import { Brain, Send, RefreshCw } from 'lucide-react';
import ChatPanel, { type ChatMessage } from '../components/ChatPanel';
import MemoryFeed, { type Replacement } from '../components/MemoryFeed';
import MemoryDrawer from '../components/MemoryDrawer';
import ScenarioPlayer from '../components/ScenarioPlayer';
import Header from '../components/Header';
import { sendChat, getMemories, resetSession, seedPersona, type ChatResponse, type Memory } from '../lib/api';
import { watchMemories, type SaveState } from '../lib/watchMemories';
import { personaScenarios } from '../data/scenarios';

function errorText(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.';
}

interface Feed {
  recalled: ChatResponse['memories_used'];
  saveState: SaveState;
  saved: Memory[];
  replaced: Replacement[];
  interference: NonNullable<ChatResponse['interference']>;
  streamAlerts: NonNullable<ChatResponse['stream_alerts']>;
}

const EMPTY_FEED: Feed = {
  recalled: [],
  saveState: 'idle',
  saved: [],
  replaced: [],
  interference: [],
  streamAlerts: [],
};

export default function Chat() {
  const [sessionId, setSessionId] = useState(() => crypto.randomUUID());
  // The memories belong to the session; each "New Session" in the chat is a new
  // conversation of the same user.
  const [conversationId, setConversationId] = useState<string>(() => crypto.randomUUID());
  const [mode, setMode] = useState<'free' | 'guided'>('guided');
  const [selectedPersona, setSelectedPersona] = useState('developer');
  const [scenarioStep, setScenarioStep] = useState(0);

  // Single message list (includes session-break markers)
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Track which session we're in (1-based). Session breaks increment this.
  const [sessionNumber, setSessionNumber] = useState(1);

  const [feed, setFeed] = useState<Feed>(EMPTY_FEED);
  const [modelName, setModelName] = useState<string>('Amazon Nova Lite');

  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // What the engine holds for this session. `knownRef` is the same list for the
  // callbacks, so the next look can tell which facts are new.
  const [memories, setMemories] = useState<Memory[]>([]);
  const knownRef = useRef<Memory[]>([]);
  const replacedIdsRef = useRef(new Set<string>());
  const [seededCount, setSeededCount] = useState(0);
  const [seedError, setSeedError] = useState('');
  const [seeding, setSeeding] = useState(true);
  // Until the example memories are in, a new fact could not be told from them.
  const busy = isLoading || seeding;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // One watch at a time: a new message, a reset or leaving the page ends it.
  const watchRef = useRef<AbortController | null>(null);
  const sessionRef = useRef<string>(sessionId);

  const showMemories = useCallback((all: Memory[]) => {
    for (const m of all) for (const old of m.replaces) replacedIdsRef.current.add(old.id);
    const current = all.filter(m => !replacedIdsRef.current.has(m.id));
    knownRef.current = all;
    setMemories(current);
  }, []);

  const loadPersona = useCallback(async (session: string, persona: string) => {
    sessionRef.current = session;
    watchRef.current?.abort();
    replacedIdsRef.current = new Set();
    knownRef.current = [];
    setMemories([]);
    setSeededCount(0);
    setSeedError('');
    setSeeding(persona !== 'fresh');
    if (persona === 'fresh') return;
    try {
      await seedPersona(session, persona);
      const mems = await getMemories(session);
      if (sessionRef.current !== session) return;
      showMemories(mems);
      setSeededCount(mems.length);
    } catch (err) {
      if (sessionRef.current !== session) return;
      setSeedError(err instanceof Error ? err.message : 'The example memories could not be loaded.');
      throw err;
    } finally {
      if (sessionRef.current === session) setSeeding(false);
    }
  }, [showMemories]);

  // Seed the first persona on mount
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadPersona(sessionId, selectedPersona).catch(() => {});
    return () => watchRef.current?.abort();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const watchForSaved = useCallback(async (session: string) => {
    watchRef.current?.abort();
    const controller = new AbortController();
    watchRef.current = controller;
    const known = knownRef.current;
    setFeed(prev => ({ ...prev, saveState: 'saving' }));
    try {
      const saveState = await watchMemories({
        sessionId: session,
        known,
        signal: controller.signal,
        onChange: ({ memories: all, added }) => {
          showMemories(all);
          setFeed(prev => ({
            ...prev,
            saved: added,
            replaced: added.flatMap(m => m.replaces.map(old => ({ old, next: m.content }))),
          }));
        },
      });
      setFeed(prev => ({ ...prev, saveState }));
    } catch {
      // Ended by the next message, a reset or leaving the page.
    }
  }, [showMemories]);

  // Get only messages from the current session (after the last session break)
  const getCurrentSessionHistory = useCallback(() => {
    const allMsgs = [...messages];
    let lastBreakIdx = -1;
    for (let i = allMsgs.length - 1; i >= 0; i--) {
      if (allMsgs[i].role === 'session-break') {
        lastBreakIdx = i;
        break;
      }
    }
    return allMsgs
      .slice(lastBreakIdx + 1)
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  }, [messages]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || busy) return;
    watchRef.current?.abort();

    const userMsg: ChatMessage = { role: 'user', content: text.trim() };
    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);
    setInput('');

    const history = [...getCurrentSessionHistory(), { role: 'user' as const, content: text.trim() }];

    let answered = false;
    try {
      // Fire main (with_memory) request + counterfactual (without_memory) in parallel
      const [mainResult, counterfactualResult] = await Promise.allSettled([
        sendChat({ messages: history, session_id: sessionId, conversation_id: conversationId, mode: 'with_memory' }),
        // Counterfactual: only the current message, no history, no memory
        sendChat({ messages: [{ role: 'user', content: text.trim() }], session_id: sessionId, conversation_id: conversationId, mode: 'without_memory' }),
      ]);

      // The visitor started over while this was on its way.
      if (sessionRef.current !== sessionId) return;

      let assistantContent = '';
      let counterfactual: string | undefined;

      if (mainResult.status === 'fulfilled') {
        const r = mainResult.value;
        answered = true;
        assistantContent = r.response ?? '';
        setFeed({
          ...EMPTY_FEED,
          recalled: r.memories_used || [],
          interference: r.interference || [],
          streamAlerts: r.stream_alerts || [],
        });
        void watchForSaved(sessionId);
        if (r.model) setModelName(r.model);
      } else {
        setFeed(EMPTY_FEED);
        assistantContent = errorText(mainResult.reason);
      }

      if (counterfactualResult.status === 'fulfilled') {
        counterfactual = counterfactualResult.value.response ?? '';
      }

      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: assistantContent,
          memoriesUsed: mainResult.status === 'fulfilled' ? (mainResult.value.memories_used ?? []) : [],
          counterfactual,
        },
      ]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', content: errorText(err) }]);
    }

    setIsLoading(false);

    if (mode === 'guided' && answered) {
      setScenarioStep(prev => prev + 1);
    }
  }, [getCurrentSessionHistory, sessionId, conversationId, mode, busy, watchForSaved]);

  const handleSessionBreak = useCallback(() => {
    const newSessionNum = sessionNumber + 1;
    setSessionNumber(newSessionNum);
    setConversationId(crypto.randomUUID());
    setMessages(prev => [
      ...prev,
      { role: 'session-break', content: `Session ${newSessionNum}` },
    ]);
    if (mode === 'guided') {
      setScenarioStep(prev => prev + 1);
    }
  }, [sessionNumber, mode]);

  // A fresh session each time, so replays and personas never mix and never
  // pile up memories on the same agent.
  const startOver = useCallback(async (persona: string) => {
    resetSession(sessionId).catch(() => {});
    const freshSession = crypto.randomUUID();
    setSessionId(freshSession);
    setConversationId(crypto.randomUUID());
    setSelectedPersona(persona);
    setMessages([]);
    setIsLoading(false);
    setFeed(EMPTY_FEED);
    setScenarioStep(0);
    setSessionNumber(1);
    await loadPersona(freshSession, persona);
  }, [sessionId, loadPersona]);

  const handleReset = useCallback(() => {
    startOver(selectedPersona).catch(() => {});
  }, [startOver, selectedPersona]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const scenario = personaScenarios[selectedPersona] ?? personaScenarios.developer;

  const personaLabels: Record<string, string> = {
    developer: 'Software Developer',
    student: 'CS Student',
    pm: 'Product Manager',
    fresh: 'Fresh Start',
  };
  const personaLabel = personaLabels[selectedPersona] ?? selectedPersona;

  return (
    <div className="flex flex-col min-h-screen lg:h-screen lg:overflow-hidden">
      <Header
        selectedPersona={selectedPersona}
        onSelectPersona={startOver}
        mode={mode}
        onToggleMode={() => setMode(m => (m === 'free' ? 'guided' : 'free'))}
        onReset={handleReset}
      />

      {/* Seeded memory banner */}
      {seedError && (
        <div role="alert" className="shrink-0 mx-3 mt-2 flex items-center gap-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-300">
          {seedError}
          <button onClick={handleReset} className="ml-auto font-medium underline underline-offset-2 hover:text-red-200 cursor-pointer">
            Try again
          </button>
        </div>
      )}
      {seededCount > 0 && (
        <div className="shrink-0 mx-3 mt-2 flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/8 border border-emerald-500/20">
          <Brain size={14} className="text-emerald-400 shrink-0" />
          <span className="text-xs text-zinc-300">
            The <span className="font-medium text-emerald-300">{personaLabel}</span> persona starts with <span className="font-medium text-emerald-400">{seededCount} example memories</span>
          </span>
          <button
            onClick={() => setDrawerOpen(true)}
            className="ml-auto shrink-0 text-[11px] font-medium text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer underline underline-offset-2"
          >
            View memory bank
          </button>
        </div>
      )}

      {/* Main content area */}
      <div className="lg:flex-1 lg:min-h-0 flex flex-col lg:flex-row gap-3 p-3">
        {/* Chat panel */}
        <div className="h-[65vh] lg:h-auto lg:flex-1 lg:min-h-0">
          <ChatPanel
            title="MenteDB Demo"
            subtitle="The same message to the same model, once without memory and once with it"
            messages={messages}
            isLoading={isLoading}
            accentColor="emerald"
            model={modelName}
            sessionNumber={sessionNumber}
          />
        </div>

        {/* Memory feed sidebar */}
        <div className="w-full lg:w-72 xl:w-80 shrink-0 h-72 lg:h-auto">
          <MemoryFeed
            {...feed}
            totalMemories={memories.length}
            avgHealth={memories.length ? memories.reduce((sum, m) => sum + m.health, 0) / memories.length : 0}
            onViewMemories={() => setDrawerOpen(true)}
          />
        </div>
      </div>

      {/* Bottom controls */}
      <div className="sticky bottom-0 z-10 lg:static shrink-0 p-3 space-y-3 border-t border-zinc-800 bg-zinc-950">
        {mode === 'guided' && (
          <ScenarioPlayer
            scenario={scenario}
            currentStep={scenarioStep}
            onSendStep={sendMessage}
            onSessionBreak={handleSessionBreak}
            isLoading={busy}
          />
        )}

        <form onSubmit={handleSubmit} className="flex gap-2">
          <button
            type="button"
            onClick={handleSessionBreak}
            disabled={busy || messages.length === 0}
            className="px-3 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 text-sm font-medium hover:bg-amber-500/20 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1.5 shrink-0"
            title="Start a new session: the chat is cleared, the memories stay"
            aria-label="New session"
          >
            <RefreshCw size={13} />
            <span className="hidden sm:inline">New Session</span>
          </button>
          <input
            ref={inputRef}
            type="text"
            aria-label="Your message"
            maxLength={600}
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={seeding ? 'Loading the example memories' : mode === 'guided' ? "Send the step above, or type your own message" : "Type a message"}
            disabled={busy}
            className="flex-1 px-4 py-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
          >
            <Send size={14} />
            Send
          </button>
        </form>
      </div>

      <MemoryDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        memories={memories}
      />
    </div>
  );
}
