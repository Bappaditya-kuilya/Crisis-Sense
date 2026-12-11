import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Loader2,
  Megaphone,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  User,
  Zap,
} from "lucide-react";
import type {
  CommandChatModel,
  CommandChatRole,
  CommandChatTurn,
  LiveReliefResource,
  QueueStats,
} from "../types/incident";
import { streamCommandChatApi } from "../lib/api";

interface ChatMessageItem {
  id: string;
  role: "user" | "model";
  text: string;
  model?: CommandChatModel;
  timestamp: string;
  piiMaskedCount?: number;
}

interface PersonaUiMeta {
  id: CommandChatRole;
  title: string;
  shortLabel: string;
  subtitle: string;
  defaultModel: CommandChatModel;
  icon: React.ComponentType<{ className?: string }>;
  starters: string[];
}

const PERSONA_LIST: PersonaUiMeta[] = [
  {
    id: "command_advisor",
    title: "Command Triage Advisor",
    shortLabel: "Triage Advisor",
    subtitle: "Analyzes P0/P1 priorities, withheld unlocated pins, and staging plans.",
    defaultModel: "gemini-4-hydrogen",
    icon: ShieldAlert,
    starters: [
      "Summarize all Critical (P0) incidents and which ones still need human verification.",
      "Which incidents are currently withheld from the verified map and why?",
      "Suggest a human-approved staging plan for our standby NDRF boats and ambulances.",
    ],
  },
  {
    id: "advisory_drafter",
    title: "Multilingual Advisory Drafter",
    shortLabel: "Advisory Drafter",
    subtitle: "Drafts EN / Hindi / Bengali evacuation bulletins grounded in open shelters.",
    defaultModel: "gemini-4-hydrogen",
    icon: Megaphone,
    starters: [
      "Draft an urgent flood evacuation alert for Haldia & Digha in English, Hindi, and Bengali.",
      "Write a concise 150-character offline SMS safety broadcast for Contai residents.",
      "List currently open flood shelters with available capacity for a public bulletin.",
    ],
  },
  {
    id: "rapid_field_guide",
    title: "Rapid Field & First-Aid Guide",
    shortLabel: "Rapid Field Guide",
    subtitle: "Ultra-fast life-safety precautions and offline SMS syntax (Flash-Lite).",
    defaultModel: "gemini-3.5-flash-lite",
    icon: Zap,
    starters: [
      "Give 5 immediate safety steps if floodwater enters the ground floor at night.",
      "How should citizens format an offline compact SMS alert with zero internet?",
      "Which operational hospitals and official helplines should be prioritized right now?",
    ],
  },
];

const STORAGE_KEY = "crisissense.command_chat_threads.v1";

type ThreadMap = Record<CommandChatRole, ChatMessageItem[]>;

const EMPTY_THREADS: ThreadMap = {
  command_advisor: [],
  advisory_drafter: [],
  rapid_field_guide: [],
};

function loadStoredThreads(): ThreadMap {
  if (typeof window === "undefined") return EMPTY_THREADS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_THREADS;
    const parsed = JSON.parse(raw) as Partial<ThreadMap>;
    return {
      command_advisor: Array.isArray(parsed.command_advisor)
        ? parsed.command_advisor.slice(-24)
        : [],
      advisory_drafter: Array.isArray(parsed.advisory_drafter)
        ? parsed.advisory_drafter.slice(-24)
        : [],
      rapid_field_guide: Array.isArray(parsed.rapid_field_guide)
        ? parsed.rapid_field_guide.slice(-24)
        : [],
    };
  } catch {
    return EMPTY_THREADS;
  }
}

/**
 * Renders inline **bold** and `code` spans safely via pure React nodes (zero innerHTML).
 */
function renderInlineTokens(line: string, keyPrefix: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((segment, idx) => {
    if (segment.startsWith("**") && segment.endsWith("**") && segment.length > 4) {
      return (
        <strong
          key={`${keyPrefix}-b-${idx}`}
          className="font-semibold text-slate-950 dark:text-white"
        >
          {segment.slice(2, -2)}
        </strong>
      );
    }
    if (segment.startsWith("`") && segment.endsWith("`") && segment.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[12px] text-slate-900 dark:text-emerald-300"
        >
          {segment.slice(1, -1)}
        </code>
      );
    }
    if (segment.startsWith("*") && segment.endsWith("*") && segment.length > 2) {
      return (
        <em key={`${keyPrefix}-i-${idx}`} className="italic text-slate-600 dark:text-slate-300">
          {segment.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{segment}</React.Fragment>;
  });
}

function FormattedChatText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed break-words">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={`sp-${i}`} className="h-1" />;
        }
        const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={`li-${i}`} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 shrink-0" />
              <span className="flex-1">{renderInlineTokens(bulletMatch[1], `li-${i}`)}</span>
            </div>
          );
        }
        const numMatch = trimmed.match(/^(\d+\.)\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={`ol-${i}`} className="flex items-start gap-2 pl-0.5">
              <span className="font-mono text-[12px] font-bold text-slate-500 dark:text-slate-400 shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <span className="flex-1">{renderInlineTokens(numMatch[2], `ol-${i}`)}</span>
            </div>
          );
        }
        return <p key={`p-${i}`}>{renderInlineTokens(line, `p-${i}`)}</p>;
      })}
    </div>
  );
}

interface CommandChatViewProps {
  stats: QueueStats;
  resources: LiveReliefResource[];
  geminiConnected: boolean;
}

export function CommandChatView({ stats, resources, geminiConnected }: CommandChatViewProps) {
  const [persona, setPersona] = useState<CommandChatRole>("command_advisor");
  const [selectedModel, setSelectedModel] = useState<CommandChatModel>("gemini-4-hydrogen");
  const [threads, setThreads] = useState<ThreadMap>(() => loadStoredThreads());
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activePersonaMeta = useMemo(
    () => PERSONA_LIST.find((p) => p.id === persona) ?? PERSONA_LIST[0],
    [persona],
  );

  const activeMessages = threads[persona];
  const openShelterCount = useMemo(
    () => resources.filter((r) => r.type === "shelter" && r.status !== "Full").length,
    [resources],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(threads));
    } catch {
      // Ignore private-browsing storage quota issues
    }
  }, [threads]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeMessages, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSelectPersona = (next: CommandChatRole) => {
    if (streaming) return;
    setPersona(next);
    const meta = PERSONA_LIST.find((p) => p.id === next);
    if (meta) {
      setSelectedModel(meta.defaultModel);
    }
    setErrorMsg(null);
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const handleClearThread = () => {
    if (streaming) return;
    setThreads((prev) => ({ ...prev, [persona]: [] }));
    setErrorMsg(null);
  };

  const sendMessage = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim();
    if (!trimmed || streaming) return;

    setErrorMsg(null);
    setInput("");

    const priorHistory: CommandChatTurn[] = activeMessages
      .filter((m) => m.text.trim().length > 0)
      .slice(-20)
      .map((m) => ({ role: m.role, text: m.text }));

    const nowIso = new Date().toISOString();
    const userMsgId = `u-${crypto.randomUUID().slice(0, 8)}`;
    const modelMsgId = `m-${crypto.randomUUID().slice(0, 8)}`;

    const userMsg: ChatMessageItem = {
      id: userMsgId,
      role: "user",
      text: trimmed,
      timestamp: nowIso,
    };

    const placeholderModelMsg: ChatMessageItem = {
      id: modelMsgId,
      role: "model",
      text: "",
      model: selectedModel,
      timestamp: nowIso,
    };

    setThreads((prev) => ({
      ...prev,
      [persona]: [...prev[persona], userMsg, placeholderModelMsg].slice(-24),
    }));

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    try {
      const result = await streamCommandChatApi({
        message: trimmed,
        history: priorHistory,
        persona,
        model: selectedModel,
        signal: controller.signal,
        onDelta: (delta) => {
          setThreads((prev) => ({
            ...prev,
            [persona]: prev[persona].map((item) =>
              item.id === modelMsgId ? { ...item, text: item.text + delta } : item,
            ),
          }));
        },
      });

      setThreads((prev) => ({
        ...prev,
        [persona]: prev[persona].map((item) =>
          item.id === modelMsgId
            ? {
                ...item,
                text: result.reply,
                model: result.model,
                timestamp: result.responded_at,
                piiMaskedCount: result.pii_masked_count,
              }
            : item,
        ),
      }));
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      if (isAbort) {
        setThreads((prev) => ({
          ...prev,
          [persona]: prev[persona].filter(
            (item) => !(item.id === modelMsgId && item.text.trim().length === 0),
          ),
        }));
      } else {
        setThreads((prev) => ({
          ...prev,
          [persona]: prev[persona].filter((item) => item.id !== modelMsgId),
        }));
        setErrorMsg(
          err instanceof Error ? err.message : "Unable to complete Gemini chat turn. Please retry.",
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // Clipboard unavailable in restricted frame
    }
  };

  return (
    <div data-testid="command-chat-view" className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Gemini Command Advisor Chat
          </h1>
          <p className="mt-0.5 text-[13px] text-slate-600 dark:text-slate-400">
            Multi-turn disaster operations assistant grounded in live incident queues, shelter
            capacity, and coastal weather. Strictly decision-support — never auto-dispatches.
          </p>
        </div>

        {/* Live Context Sync Summary */}
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 px-3 py-1.5 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
            <span className="text-rose-600 dark:text-rose-400 font-bold">{stats.critical}</span> P0
            ·{" "}
            <span className="text-amber-600 dark:text-amber-400 font-bold">
              {stats.needs_verification}
            </span>{" "}
            unverified ·{" "}
            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
              {openShelterCount}
            </span>{" "}
            open shelters
          </div>
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold ${
              geminiConnected
                ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
                : "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{geminiConnected ? "Gemini Live" : "API Key Required"}</span>
          </div>
        </div>
      </div>

      {/* Role Selector Cards */}
      <div
        role="tablist"
        aria-label="Chatbot specialist roles"
        className="grid grid-cols-1 md:grid-cols-3 gap-3"
      >
        {PERSONA_LIST.map((item) => {
          const Icon = item.icon;
          const active = persona === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`chat-role-${item.id}`}
              onClick={() => handleSelectPersona(item.id)}
              disabled={streaming}
              className={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer disabled:opacity-60 ${
                active
                  ? "bg-[#121720] dark:bg-slate-800 text-white border-[#121720] dark:border-slate-600 shadow-sm"
                  : "bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? "text-[#E54D3D]" : "text-slate-500 dark:text-slate-400"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-display text-[13.5px] font-bold truncate">
                    {item.title}
                  </span>
                </div>
                <span
                  className={`font-mono text-[10.5px] px-1.5 py-0.5 rounded shrink-0 ${
                    active
                      ? "bg-white/10 text-emerald-300"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {item.defaultModel === "gemini-4-hydrogen" ? "Hydrogen" : "Flash-Lite"}
                </span>
              </div>
              <p
                className={`mt-1 text-[11.5px] leading-snug ${
                  active ? "text-slate-300" : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {item.subtitle}
              </p>
            </button>
          );
        })}
      </div>

      {/* Main Chat Container */}
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/85 dark:border-slate-800 shadow-[0_8px_24px_-16px_rgba(15,23,42,0.14)] flex flex-col h-[calc(100vh-355px)] min-h-[420px] max-h-[620px] overflow-hidden">
        {/* Chat Thread Toolbar */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#121720] dark:bg-slate-800 text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-[14px] font-bold text-slate-900 dark:text-slate-100 truncate">
                {activePersonaMeta.title}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Multi-turn memory active ({activeMessages.length} messages) · Auto PII masking
                enabled
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Model Speed Selector */}
            <div
              role="group"
              aria-label="Gemini model selection"
              className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-0.5 text-[11.5px] font-semibold"
            >
              <button
                type="button"
                data-testid="chat-model-hydrogen"
                onClick={() => setSelectedModel("gemini-4-hydrogen")}
                disabled={streaming}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  selectedModel === "gemini-4-hydrogen"
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                General · Hydrogen
              </button>
              <button
                type="button"
                data-testid="chat-model-flash-lite"
                onClick={() => setSelectedModel("gemini-3.5-flash-lite")}
                disabled={streaming}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  selectedModel === "gemini-3.5-flash-lite"
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Fast · Flash-Lite
              </button>
            </div>

            <button
              type="button"
              data-testid="chat-clear-btn"
              onClick={handleClearThread}
              disabled={streaming || activeMessages.length === 0}
              title="Clear conversation thread"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          </div>
        </div>

        {/* Scrollable Message Thread */}
        <div
          data-testid="chat-message-thread"
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4"
        >
          {activeMessages.length === 0 ? (
            <div className="h-full flex flex-col justify-center max-w-2xl mx-auto space-y-4 py-4">
              <div className="space-y-1">
                <div className="text-[12px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Role System Instruction Active · {selectedModel}
                </div>
                <h2 className="font-display text-[18px] font-bold text-slate-900 dark:text-slate-100">
                  Ask {activePersonaMeta.title} about the live Purba Medinipur situation
                </h2>
                <p className="text-[13px] text-slate-600 dark:text-slate-400">
                  Your follow-up turns stay in memory so you can refine priorities, translate alerts
                  into Hindi or Bengali, or review unlocated reports step by step.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {activePersonaMeta.starters.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    data-testid={`chat-starter-${idx}`}
                    onClick={() => void sendMessage(prompt)}
                    disabled={streaming}
                    className="text-left rounded-xl bg-slate-50 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 text-[13px] font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeMessages.map((msg) => {
              const isUser = msg.role === "user";
              const isStreamingPlaceholder = !isUser && streaming && msg.text.length === 0;
              return (
                <div
                  key={msg.id}
                  data-testid={isUser ? "chat-msg-user" : "chat-msg-model"}
                  className={`flex items-start gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser && (
                    <div className="w-7 h-7 rounded-lg bg-[#121720] dark:bg-slate-800 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-3.5 h-3.5 text-[#E54D3D]" aria-hidden="true" />
                    </div>
                  )}

                  <div
                    className={`max-w-[84%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? "bg-[#121720] text-white dark:bg-slate-800 rounded-tr-sm"
                        : "bg-slate-50 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200 rounded-tl-sm"
                    }`}
                  >
                    {isStreamingPlaceholder ? (
                      <div className="flex items-center gap-2 text-[12.5px] text-slate-500 dark:text-slate-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Streaming response from {msg.model ?? selectedModel}...</span>
                      </div>
                    ) : isUser ? (
                      <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                    ) : (
                      <FormattedChatText text={msg.text} />
                    )}

                    <div
                      className={`mt-2 pt-1.5 border-t flex items-center justify-between gap-3 text-[10.5px] ${
                        isUser
                          ? "border-white/10 text-slate-400"
                          : "border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      <span className="font-mono">
                        {isUser ? "Operator" : (msg.model ?? selectedModel)} ·{" "}
                        {new Date(msg.timestamp).toLocaleTimeString("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                        })}
                        {!isUser && msg.piiMaskedCount && msg.piiMaskedCount > 0
                          ? ` · ${msg.piiMaskedCount} PII masked`
                          : ""}
                      </span>

                      {!isUser && msg.text.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isUser && (
                    <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div
            data-testid="chat-error-banner"
            role="alert"
            className="mx-4 sm:mx-5 mb-2 flex items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2 text-[12px] font-medium text-rose-800 dark:text-rose-200"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="break-words">{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[11.5px] font-bold underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Composer Form */}
        <form
          onSubmit={handleSubmit}
          className="px-4 sm:px-5 py-3 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50"
        >
          <div className="flex items-end gap-2.5">
            <label htmlFor="command-chat-input" className="sr-only">
              Message {activePersonaMeta.title}
            </label>
            <textarea
              id="command-chat-input"
              data-testid="chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={streaming}
              placeholder={`Message ${activePersonaMeta.title} (${selectedModel})... Press Enter to send`}
              className="flex-1 resize-none rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-[13.5px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-emerald-500/30 disabled:opacity-60"
            />
            {streaming ? (
              <button
                type="button"
                data-testid="chat-stop-btn"
                onClick={handleStopStreaming}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-3 text-[13px] font-bold transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                data-testid="chat-send-btn"
                disabled={!input.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#121720] hover:bg-slate-800 dark:bg-[#E54D3D] dark:hover:bg-[#DC2626] text-white px-4 py-3 text-[13px] font-bold transition-colors disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>Send</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
