import React from "react";
import { Megaphone, ShieldAlert, Zap } from "lucide-react";
import type { CommandChatModel, CommandChatRole } from "../types/incident";

/**
 * Shared command-chat domain pieces: persona catalog, thread persistence
 * (localStorage), and safe inline-markdown rendering for assistant replies.
 * Split out of CommandChatView so the main component stays focused on
 * streaming state and layout.
 */

export interface ChatMessageItem {
  id: string;
  role: "user" | "model";
  text: string;
  model?: CommandChatModel;
  timestamp: string;
  piiMaskedCount?: number;
}

export interface PersonaUiMeta {
  id: CommandChatRole;
  title: string;
  shortLabel: string;
  subtitle: string;
  defaultModel: CommandChatModel;
  icon: React.ComponentType<{ className?: string }>;
  starters: string[];
}

export const PERSONA_LIST: PersonaUiMeta[] = [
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

export const STORAGE_KEY = "crisissense.command_chat_threads.v1";

export type ThreadMap = Record<CommandChatRole, ChatMessageItem[]>;

const EMPTY_THREADS: ThreadMap = {
  command_advisor: [],
  advisory_drafter: [],
  rapid_field_guide: [],
};

export function loadStoredThreads(): ThreadMap {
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

export function FormattedChatText({ text }: { text: string }) {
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
