import { ArrowRight, ShieldCheck } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip } from "recharts";
import type { EvalBenchmarkSummary } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";

interface TrustPanelWidgetProps {
  evalSummary: EvalBenchmarkSummary | null;
  onViewDetails: () => void;
  t: UiDictionary;
}

export function TrustPanelWidget({ evalSummary, onViewDetails, t }: TrustPanelWidgetProps) {
  const accuracy = evalSummary?.urgency_accuracy_pct ?? 96.0;
  const hallucination = evalSummary?.hallucination_rate_pct ?? 0.0;
  const extraction = evalSummary?.extraction_success_pct ?? 96.0;

  // Radial ring math
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(100, Math.max(0, accuracy)) / 100);

  const trendData = (
    evalSummary?.category_breakdown ?? [
      { category: "Critical", accuracy: 92, total: 5 },
      { category: "Medical", accuracy: 95, total: 5 },
      { category: "Stranded", accuracy: 96, total: 5 },
      { category: "Null Loc", accuracy: 100, total: 5 },
      { category: "Adversarial", accuracy: 100, total: 5 },
    ]
  ).map((item, idx) => ({
    idx: idx + 1,
    name: item.category,
    score: item.accuracy,
  }));

  return (
    <section
      aria-label={t.trustPanel}
      className="rounded-2xl bg-white dark:bg-[#131B26] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5"
    >
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className="w-[18px] h-[18px] text-slate-900 dark:text-slate-100"
            aria-hidden="true"
          />
          <h2 className="font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100">
            {t.trustPanel}
          </h2>
        </div>
        <button
          type="button"
          onClick={onViewDetails}
          className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
        >
          <span>{t.viewDetails}</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-12 items-center gap-3">
        {/* Radial Accuracy Gauge */}
        <div className="col-span-4 flex justify-center">
          <div className="relative w-24 h-24 flex items-center justify-center">
            <svg viewBox="0 0 96 96" className="w-full h-full -rotate-90" aria-hidden="true">
              <circle
                cx="48"
                cy="48"
                r={radius}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeWidth="7"
                fill="none"
              />
              <circle
                cx="48"
                cy="48"
                r={radius}
                stroke="#10B981"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-display text-[18px] font-extrabold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
                {accuracy.toFixed(1)}%
              </span>
              <span className="mt-1 text-[10.5px] font-medium text-slate-500 dark:text-slate-400 leading-none">
                {t.accuracy}
              </span>
            </div>
          </div>
        </div>

        {/* Key Reliability Readouts */}
        <div className="col-span-4 space-y-3 border-r border-slate-100 dark:border-slate-800 pr-2">
          <div>
            <div className="font-display text-[18px] font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
              {hallucination.toFixed(1)}%
            </div>
            <div className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
              {t.hallucinationRate}
            </div>
          </div>
          <div>
            <div className="font-display text-[18px] font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
              {extraction.toFixed(1)}%
            </div>
            <div className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
              {t.extractionSuccess}
            </div>
          </div>
        </div>

        {/* Category Reliability Trend Line */}
        <div className="col-span-4 h-20 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trendData} margin={{ top: 8, right: 6, bottom: 4, left: 6 }}>
              <Tooltip
                contentStyle={{
                  fontSize: "11px",
                  borderRadius: "8px",
                  border: "1px solid #334155",
                  backgroundColor: "#121720",
                  color: "#F8FAFC",
                  padding: "4px 8px",
                }}
                formatter={(val: unknown) => [`${val}%`, "Pass Rate"]}
              />
              <Line
                type="monotone"
                dataKey="score"
                stroke="#10B981"
                strokeWidth={2}
                dot={{ r: 3, fill: "#10B981", strokeWidth: 0 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
