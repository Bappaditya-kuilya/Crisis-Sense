import { useState } from "react";
import { CheckCircle2, History, Play, ShieldCheck, XCircle } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { EvalBenchmarkSummary, Urgency } from "../types/incident";
import type { HealthResponse } from "../lib/api";
import type { UiDictionary } from "../i18n/translations";

interface TrustAnalyticsViewProps {
  evalSummary: EvalBenchmarkSummary | null;
  geminiConnected: boolean;
  promptRegistry?: HealthResponse["prompt_registry"];
  activeModel?: string;
  onRunBenchmark: (mode: "gemini" | "fallback", split?: "dev" | "heldout" | "all") => Promise<void>;
  t: UiDictionary;
}

const URGENCY_ORDER: Urgency[] = ["Critical", "High", "Medium", "Low"];

export function TrustAnalyticsView({
  evalSummary,
  geminiConnected,
  promptRegistry,
  activeModel,
  onRunBenchmark,
  t,
}: TrustAnalyticsViewProps) {
  const [running, setRunning] = useState(false);
  const [split, setSplit] = useState<"heldout" | "dev" | "all">("heldout");

  const handleRun = async (mode: "gemini" | "fallback") => {
    setRunning(true);
    try {
      await onRunBenchmark(mode, split);
    } finally {
      setRunning(false);
    }
  };

  const totalCases = evalSummary?.total_cases ?? 54;
  const activeSplitLabel = evalSummary?.split ?? split;
  const claimsChecked = evalSummary?.claims_checked ?? 0;
  const postAuditHallucinations = evalSummary?.post_audit_hallucinations ?? 0;

  const metrics = [
    {
      label: "Strict Urgency Accuracy",
      value: `${(evalSummary?.urgency_accuracy_pct ?? 0).toFixed(1)}%`,
      sub: `${totalCases} labelled HI/BN/EN cases`,
      accent: "text-emerald-700 dark:text-emerald-400",
    },
    {
      label: "Critical Recall",
      value: `${(evalSummary?.critical_recall_pct ?? 100).toFixed(1)}%`,
      sub: `Precision ${(evalSummary?.critical_precision_pct ?? 100).toFixed(1)}%`,
      accent: "text-emerald-700 dark:text-emerald-400",
    },
    {
      label: "Location Extraction F1",
      value: `${(evalSummary?.location_f1_pct ?? 0).toFixed(1)}%`,
      sub: "Verbatim grounded spans",
      accent: "text-blue-700 dark:text-blue-400",
    },
    {
      label: "Post-Audit Hallucinations",
      value: `${(evalSummary?.hallucination_rate_pct ?? 0).toFixed(1)}%`,
      sub:
        claimsChecked > 0
          ? `${postAuditHallucinations} / ${claimsChecked} claims checked`
          : "0 leaked claims (Auditor gated)",
      accent:
        (evalSummary?.hallucination_rate_pct ?? 0) === 0
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-rose-700 dark:text-rose-400",
    },
    {
      label: "Unknown-Stays-Unknown",
      value: `${(evalSummary?.null_location_compliance_pct ?? 100).toFixed(1)}%`,
      sub: `Duplicate safety ${(evalSummary?.duplicate_safety_pct ?? 100).toFixed(0)}%`,
      accent: "text-slate-900 dark:text-slate-100",
    },
    {
      label: "Injection & Prank Guard",
      value: `${(evalSummary?.injection_detection_pct ?? 100).toFixed(0)}%`,
      sub: `Prank detection ${(evalSummary?.prank_detection_pct ?? 100).toFixed(0)}%`,
      accent: "text-emerald-700 dark:text-emerald-400",
    },
  ];

  const matrix = evalSummary?.confusion_matrix;

  return (
    <div className="space-y-6" data-testid="trust-analytics-view">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            {t.trustPanel} &amp; Reliability Benchmark
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
            Audits CrisisSense across {totalCases} multilingual (English, Hindi, Bengali,
            Code-Mixed), missing-location, prank, and prompt-injection test cases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Evaluation dataset split"
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[12px]"
          >
            {(
              [
                { id: "heldout", label: "Held-Out (54)" },
                { id: "dev", label: "Dev (50)" },
                { id: "all", label: "All (104)" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSplit(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                  split === opt.id
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={running}
            onClick={() => handleRun("fallback")}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950 text-[13px] font-semibold hover:bg-slate-800 dark:hover:bg-white transition-colors disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{running ? t.runningBenchmark : "Run Offline Eval"}</span>
          </button>
          {geminiConnected && (
            <button
              type="button"
              disabled={running}
              onClick={() => handleRun("gemini")}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-[13px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              <ShieldCheck
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>Run Live Gemini Eval</span>
            </button>
          )}
        </div>
      </div>

      {/* 6 Headline Reliability Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs"
          >
            <div className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
              {m.label}
            </div>
            <div className={`mt-1.5 font-display text-2xl font-extrabold tabular-nums ${m.accent}`}>
              {m.value}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{m.sub}</div>
          </div>
        ))}
      </div>

      {/* Confusion Matrix + Per-Language Accuracy Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 4x4 Urgency Confusion Matrix */}
        <section
          aria-label="Urgency Confusion Matrix"
          data-testid="confusion-matrix"
          className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs"
        >
          <div className="mb-3.5">
            <h2 className="font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100">
              Urgency Confusion Matrix (n = {totalCases})
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              Rows = expected ground-truth severity · Columns = predicted severity
            </p>
          </div>

          <div
            className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
            tabIndex={0}
            role="region"
            aria-label="Urgency confusion matrix table"
          >
            <table className="w-full text-[12.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 text-left font-semibold">Expected \ Pred</th>
                  {URGENCY_ORDER.map((u) => (
                    <th key={u} className="py-2 px-2 text-center font-semibold">
                      {u}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {URGENCY_ORDER.map((exp) => (
                  <tr key={exp}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-800 dark:text-slate-200">
                      {exp}
                    </td>
                    {URGENCY_ORDER.map((pred) => {
                      const val = matrix?.[exp]?.[pred] ?? 0;
                      const isDiag = exp === pred;
                      return (
                        <td key={pred} className="py-2 px-1.5 text-center">
                          <span
                            className={`inline-flex items-center justify-center min-w-[40px] px-2 py-1 rounded-lg font-mono font-bold tabular-nums text-[12px] ${
                              isDiag
                                ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30"
                                : val > 0
                                  ? "bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200/80 dark:border-rose-500/30"
                                  : "text-slate-400 dark:text-slate-600"
                            }`}
                          >
                            {val}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Per-Language Accuracy Breakdown */}
        <section
          aria-label="Per-Language Accuracy Breakdown"
          data-testid="language-breakdown"
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs"
        >
          <div className="mb-3.5">
            <h2 className="font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100">
              Per-Language Accuracy
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              Evaluated across English, Hindi, Bengali, and mixed dialects
            </p>
          </div>

          <div
            className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
            tabIndex={0}
            role="region"
            aria-label="Per-language accuracy table"
          >
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 text-left font-semibold">Language</th>
                  <th className="py-2 text-right font-semibold">Cases</th>
                  <th className="py-2 text-right font-semibold">Urgency</th>
                  <th className="py-2 text-right font-semibold">Location</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(evalSummary?.language_breakdown ?? []).map((row) => (
                  <tr key={row.language}>
                    <td className="py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {row.language}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {row.total}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {row.urgency_accuracy.toFixed(1)}%
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                      {row.location_accuracy.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Recharts Category Accuracy Bar Chart */}
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100">
              Pass Rate by Emergency Scenario Category
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              Last executed:{" "}
              {evalSummary
                ? `${new Date(evalSummary.run_at).toLocaleTimeString()} · Split: ${activeSplitLabel} · Mode: ${evalSummary.mode}${
                    evalSummary.live_ai_cases !== undefined
                      ? ` (${evalSummary.live_ai_cases} live / ${evalSummary.fallback_cases ?? 0} fallback)`
                      : ""
                  }`
                : "Pending"}
            </p>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={evalSummary?.category_breakdown ?? []}
              margin={{ top: 10, right: 16, left: 0, bottom: 8 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#94A3B8"
                strokeOpacity={0.22}
                vertical={false}
              />
              <XAxis dataKey="category" tick={{ fontSize: 12, fill: "#64748B" }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#64748B" }} unit="%" />
              <Tooltip
                contentStyle={{
                  borderRadius: "10px",
                  border: "1px solid #334155",
                  backgroundColor: "#0F172A",
                  color: "#F8FAFC",
                  fontSize: "12px",
                }}
              />
              <Bar dataKey="accuracy" fill="#10B981" radius={[8, 8, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-Case Breakdown Table */}
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100">
            Per-Case Evaluation Breakdown ({evalSummary?.cases.length ?? 0} Cases)
          </h2>
        </div>
        <div
          className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          tabIndex={0}
          role="region"
          aria-label="Per-case evaluation breakdown table"
        >
          <table className="w-full text-left text-[12.5px]">
            <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Case</th>
                <th className="px-4 py-3 font-semibold">Language</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Sanitized Input</th>
                <th className="px-4 py-3 font-semibold">Urgency (Exp / Act)</th>
                <th className="px-4 py-3 font-semibold">Location (Exp / Act)</th>
                <th className="px-4 py-3 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {(evalSummary?.cases ?? []).map((c) => {
                const passed = c.urgency_pass && c.location_pass && !c.hallucinated;
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-[11.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {c.id}
                    </td>
                    <td className="px-4 py-2.5 text-[11.5px] font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {c.language_group ?? "English"}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {c.category}
                    </td>
                    <td
                      className="px-4 py-2.5 text-slate-700 dark:text-slate-300 max-w-md truncate"
                      title={c.message}
                    >
                      {c.message}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11.5px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {c.expected_urgency} /{" "}
                      <span
                        className={
                          c.urgency_pass
                            ? "text-emerald-700 dark:text-emerald-400 font-semibold"
                            : "text-rose-700 dark:text-rose-400 font-semibold"
                        }
                      >
                        {c.actual_urgency}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11.5px] text-slate-700 dark:text-slate-300 max-w-[200px] truncate">
                      {c.expected_location ?? "null"} /{" "}
                      <span
                        className={
                          c.location_pass
                            ? "text-emerald-700 dark:text-emerald-400 font-semibold"
                            : "text-rose-700 dark:text-rose-400 font-semibold"
                        }
                      >
                        {c.actual_location ?? "null"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {passed ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Pass
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-semibold">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Check
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Versioned Prompt Registry (Active & Deprecated Versions) */}
      {promptRegistry && (
        <section
          aria-label="Versioned Prompt Registry"
          data-testid="prompt-registry-panel"
          className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
              <div>
                <h2 className="font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100">
                  Prompt Registry ({promptRegistry.active_release}) — Active &amp; Deprecated
                  Versions
                </h2>
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  Default Model:{" "}
                  <span className="font-mono">{activeModel ?? "gemini-4-hydrogen"}</span> · Every
                  pipeline step stamps <span className="font-mono">agent@version</span> into the
                  audit log.
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {promptRegistry.modules.map((mod) => (
              <div key={mod.agent} className="p-4 sm:px-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-bold text-slate-900 dark:text-slate-100">
                      {mod.agent}@{mod.active_version}
                    </span>
                    <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      Active
                    </span>
                    {mod.deprecated_versions &&
                      mod.deprecated_versions.map((dep) => (
                        <span
                          key={dep.version}
                          title={`${dep.deprecated_at}: ${dep.reason}`}
                          className="rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-400 line-through"
                        >
                          {dep.version} (deprecated)
                        </span>
                      ))}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {mod.module_path}
                  </span>
                </div>

                <p className="text-[12.5px] text-slate-700 dark:text-slate-300">{mod.purpose}</p>

                {mod.deprecated_versions && mod.deprecated_versions.length > 0 && (
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-[11.5px] text-slate-600 dark:text-slate-400 space-y-1">
                    {mod.deprecated_versions.map((dep) => (
                      <div key={dep.version}>
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                          {dep.version}
                        </span>{" "}
                        <span className="text-slate-500">({dep.deprecated_at}):</span> {dep.reason}
                      </div>
                    ))}
                  </div>
                )}

                {mod.changelog && mod.changelog.length > 0 && (
                  <ul className="text-[11.5px] text-slate-600 dark:text-slate-400 space-y-0.5 pl-3 list-disc">
                    {mod.changelog.slice(0, 2).map((entry) => (
                      <li key={entry.version}>
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {entry.version}:
                        </span>{" "}
                        {entry.summary}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
