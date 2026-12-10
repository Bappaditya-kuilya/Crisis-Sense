import {
  Cloud,
  Download,
  Globe,
  LogIn,
  LogOut,
  Moon,
  RotateCcw,
  Shield,
  Sliders,
  Sun,
} from "lucide-react";
import type { UiLanguage } from "../i18n/translations";
import type { OperatorAuditCloudEntry } from "../lib/firebase";

interface SettingsViewProps {
  uiLang: UiLanguage;
  onUiLangChange: (lang: UiLanguage) => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  forceFallback: boolean;
  onToggleForceFallback: () => void;
  geminiConnected: boolean;
  activeModel?: string;
  promptVersion: string;
  onResetDemo: () => Promise<void>;
  onExportCsv: () => void;
  operatorUser: { uid: string; displayName: string | null; email: string | null } | null;
  cloudConnected: boolean;
  cloudAuditLogs: OperatorAuditCloudEntry[];
  onSignInOperator: () => Promise<void>;
  onSignOutOperator: () => Promise<void>;
}

export function SettingsView({
  uiLang,
  onUiLangChange,
  theme,
  onToggleTheme,
  forceFallback,
  onToggleForceFallback,
  geminiConnected,
  activeModel,
  promptVersion,
  onResetDemo,
  onExportCsv,
  operatorUser,
  cloudConnected,
  cloudAuditLogs,
  onSignInOperator,
  onSignOutOperator,
}: SettingsViewProps) {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
          Command Settings &amp; Safety Guardrails
        </h1>
        <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
          Configure operator interface language, operational theme, optional Cloud Firestore
          operator sign-in, and resilience fallback controls.
        </p>
      </div>

      {/* Cloud Operator Account & Operational Theme */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-display font-bold text-[15px]">
              <Cloud
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>Cloud Firestore Operator Sync</span>
            </div>
            <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              {cloudConnected ? "Online" : "Local Standby"}
            </span>
          </div>
          <p className="text-[12.5px] text-slate-600 dark:text-slate-400">
            Dashboard triage works instantly with zero login wall. Sign in with Google to mirror
            verified operator actions, advisories, and shelter updates to Cloud Firestore.
          </p>
          {operatorUser ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {operatorUser.displayName || "Verified Operator"}
                </div>
                <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                  {operatorUser.email}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOutOperator}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[12px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignInOperator}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950 text-[12.5px] font-semibold hover:bg-slate-800 dark:hover:bg-white transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in with Google (Optional)</span>
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-display font-bold text-[15px]">
            {theme === "dark" ? (
              <Moon className="w-4 h-4 text-sky-400" aria-hidden="true" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" aria-hidden="true" />
            )}
            <span>Operational Display Mode</span>
          </div>
          <p className="text-[12.5px] text-slate-600 dark:text-slate-400">
            Switch between daylight high-clarity command view and low-glare dark control-room
            operations for night cyclone shifts.
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => theme === "dark" && onToggleTheme()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-semibold transition-colors ${
                theme === "light"
                  ? "bg-[#121720] text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Daylight Mode</span>
            </button>
            <button
              type="button"
              onClick={() => theme === "light" && onToggleTheme()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-semibold transition-colors ${
                theme === "dark"
                  ? "bg-slate-100 text-slate-950"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Night Shift Dark</span>
            </button>
          </div>
        </div>
      </div>

      {/* Language & Pipeline Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-display font-bold text-[15px]">
            <Globe className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
            <span>Operator Interface Language</span>
          </div>
          <p className="text-[12.5px] text-slate-600 dark:text-slate-400">
            Instantly switches command navigation, triage cards, verification actions, and safety
            notices.
          </p>
          <div className="flex items-center gap-2 pt-1">
            {(
              [
                { id: "en", label: "English" },
                { id: "hi", label: "हिन्दी" },
                { id: "bn", label: "বাংলা" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUiLangChange(opt.id)}
                className={`px-3.5 py-2 rounded-xl text-[13px] font-semibold transition-colors ${
                  uiLang === opt.id
                    ? "bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-display font-bold text-[15px]">
            <Sliders className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
            <span>AI Failure Fallback Drill</span>
          </div>
          <p className="text-[12.5px] text-slate-600 dark:text-slate-400">
            Simulate Gemini API outage or rate-limit to verify deterministic multilingual HI/BN/EN
            triage fallback.
          </p>
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[12.5px] font-medium text-slate-800 dark:text-slate-200">
              {forceFallback
                ? "Forced Deterministic Fallback Active"
                : geminiConnected
                  ? `Live 5-Agent Gemini Pipeline (${activeModel ?? "gemini-4-hydrogen"})`
                  : "Auto Fallback (No Gemini Key)"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={forceFallback}
              onClick={onToggleForceFallback}
              className={`px-3.5 py-2 rounded-xl text-[12.5px] font-semibold transition-colors shrink-0 ${
                forceFallback
                  ? "bg-amber-600 text-white hover:bg-amber-700"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              {forceFallback ? "Disable Drill" : "Enable Fallback Mode"}
            </button>
          </div>
        </div>
      </div>

      {/* Cloud Operator Audit Feed (visible when signed in) */}
      {operatorUser && cloudAuditLogs.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-3">
          <div className="text-[14.5px] font-display font-bold text-slate-900 dark:text-slate-100">
            Recent Cloud-Synced Operator Audit Actions ({cloudAuditLogs.length})
          </div>
          <ul className="space-y-2 text-[12.5px]">
            {cloudAuditLogs.slice(0, 6).map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-3.5 py-2"
              >
                <span className="text-slate-700 dark:text-slate-300 truncate">
                  <strong className="font-mono text-[11.5px] uppercase text-slate-900 dark:text-slate-100 mr-2">
                    {entry.actionType}
                  </strong>
                  {entry.summary}
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  {entry.operatorName}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Active Safety Guardrails Summary */}
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-display font-bold text-[15px]">
          <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>Active Non-Negotiable Safeguards ({promptVersion})</span>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px] text-slate-700 dark:text-slate-300">
          <li className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
            <strong className="text-slate-900 dark:text-slate-100 block">
              Zero-Hallucination Auditor
            </strong>
            Verbatim checks strip ungrounded locations, headcounts, or injuries before persisting or
            mapping.
          </li>
          <li className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
            <strong className="text-slate-900 dark:text-slate-100 block">
              Location-Gated Deduplication
            </strong>
            Reports with missing or null locations are strictly blocked from merging or plotting on
            the Live Map.
          </li>
          <li className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
            <strong className="text-slate-900 dark:text-slate-100 block">
              Pre-LLM PII Masking &amp; XSS Strip
            </strong>
            Indian mobile numbers, 12-digit IDs, emails, and HTML/script payloads are scrubbed prior
            to storage.
          </li>
          <li className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
            <strong className="text-slate-900 dark:text-slate-100 block">
              No Auto-Dispatch Guarantee
            </strong>
            Every Planner recommendation carries{" "}
            <span className="font-mono">suggestion_only: true</span> requiring human approval.
          </li>
        </ul>
      </div>

      {/* Queue Operations */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950 text-[13px] font-semibold hover:bg-slate-800 dark:hover:bg-white transition-colors"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Export Triage Report (CSV)</span>
        </button>
        <button
          type="button"
          onClick={onResetDemo}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[13px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          <span>Reset Demo Queue to Baseline</span>
        </button>
      </div>
    </div>
  );
}
