import { useState } from "react";
import { TrendingUp } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { IntakeRateSummary } from "../utils/intakeRate";
import type { UiDictionary } from "../i18n/translations";

interface IntakeRateChartProps {
  data: IntakeRateSummary | null;
  t: UiDictionary;
}

export function IntakeRateChart({ data, t }: IntakeRateChartProps) {
  const [showCriticalHigh, setShowCriticalHigh] = useState(true);

  if (!data) {
    return (
      <section
        aria-label={t.intakeRateTitle}
        className="rounded-2xl bg-white dark:bg-[#131B26] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5"
      >
        <div className="h-44 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 animate-pulse" />
      </section>
    );
  }

  return (
    <section
      aria-label={t.intakeRateTitle}
      data-testid="intake-rate-chart"
      className="rounded-2xl bg-white dark:bg-[#131B26] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-[18px] h-[18px] text-[#E54D3D] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              {t.intakeRateTitle}
            </h2>
          </div>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
            {t.intakeRateSubtitle}
          </p>
        </div>

        {/* Clean Unboxed Tabular Summary Readouts */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-600 dark:text-slate-300 tabular-nums">
          <span>
            {t.last24hTotal}:{" "}
            <strong className="font-mono font-bold text-slate-900 dark:text-slate-100">
              {data.last24hTotal}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span>
            {t.peakRate}:{" "}
            <strong className="font-mono font-bold text-[#B91C1C] dark:text-rose-400">
              {data.peakHourCount}/hr
            </strong>{" "}
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
              ({data.peakHourLabel})
            </span>
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span>
            {t.currentHour}:{" "}
            <strong
              data-testid="intake-current-hour-count"
              className="font-mono font-bold text-slate-900 dark:text-slate-100"
            >
              {data.currentHourCount}/hr
            </strong>
          </span>
        </div>
      </div>

      {/* Recharts 24-Hour Line Chart */}
      <div className="h-[176px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data.points} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
            <XAxis
              dataKey="label"
              interval={3}
              tick={{ fontSize: 11, fill: "#94A3B8", fontFamily: "var(--font-mono)" }}
              tickLine={false}
              axisLine={{ stroke: "rgba(148,163,184,0.25)" }}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "#94A3B8", fontFamily: "var(--font-mono)" }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const point = payload[0].payload as IntakeRateSummary["points"][number];
                return (
                  <div className="rounded-xl bg-[#121720] text-white px-3.5 py-2.5 shadow-lg border border-white/10 text-[12px]">
                    <div className="font-mono text-[11px] text-slate-300 mb-1 tabular-nums">
                      {point.windowLabel}
                    </div>
                    <div className="flex items-center justify-between gap-4 tabular-nums">
                      <span className="text-slate-200">{t.allReportsSeries}</span>
                      <strong className="font-mono text-[#F87171]">{point.total}/hr</strong>
                    </div>
                    {showCriticalHigh && (
                      <div className="flex items-center justify-between gap-4 mt-0.5 tabular-nums">
                        <span className="text-slate-300">{t.criticalHighSeries}</span>
                        <strong className="font-mono text-amber-300">
                          {point.criticalHigh}/hr
                        </strong>
                      </div>
                    )}
                  </div>
                );
              }}
            />
            <Line
              type="monotone"
              dataKey="total"
              name={t.allReportsSeries}
              stroke="#E54D3D"
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 5, fill: "#E54D3D", stroke: "#FFFFFF", strokeWidth: 2 }}
              isAnimationActive={false}
            />
            {showCriticalHigh && (
              <Line
                type="monotone"
                dataKey="criticalHigh"
                name={t.criticalHighSeries}
                stroke="#F59E0B"
                strokeWidth={1.75}
                strokeDasharray="4 4"
                dot={false}
                activeDot={{ r: 4, fill: "#F59E0B", stroke: "#FFFFFF", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Footer Legend & Overlay Toggle */}
      <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-600 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-[2.5px] rounded-full bg-[#E54D3D]" aria-hidden="true" />
            <span>{t.allReportsSeries}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowCriticalHigh((v) => !v)}
            aria-pressed={showCriticalHigh}
            className={`inline-flex items-center gap-1.5 transition-opacity whitespace-nowrap ${
              showCriticalHigh
                ? "opacity-100 text-slate-700 dark:text-slate-200 font-medium"
                : "opacity-45 text-slate-500"
            }`}
          >
            <span className="w-3 border-t-2 border-dashed border-[#F59E0B]" aria-hidden="true" />
            <span>{t.criticalHighSeries}</span>
          </button>
        </div>

        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
          Avg {data.avgPerHour}/hr · Rolling 24h window
        </span>
      </div>
    </section>
  );
}
