import { useMemo, useState } from "react";
import { Layers } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Urgency } from "../types/incident";
import {
  computeUrgencySharePct,
  type IntakeRatePoint,
  type IntakeRateSummary,
} from "../utils/intakeRate";
import type { UiDictionary } from "../i18n/translations";

interface UrgencyVolumeChartProps {
  data: IntakeRateSummary | null;
  activeUrgency?: Urgency | "All";
  onSelectUrgency?: (urgency: Urgency | "All") => void;
  t: UiDictionary;
}

type ChartViewMode = "area" | "bar";

interface UrgencySeriesConfig {
  key: "critical" | "high" | "medium" | "low";
  urgency: Urgency;
  code: string;
  color: string;
  gradientId: string;
  textClass: string;
}

const URGENCY_SERIES: UrgencySeriesConfig[] = [
  {
    key: "critical",
    urgency: "Critical",
    code: "P0",
    color: "#E54D3D",
    gradientId: "urgencyGradCritical",
    textClass: "text-[#B91C1C] dark:text-rose-400",
  },
  {
    key: "high",
    urgency: "High",
    code: "P1",
    color: "#F59E0B",
    gradientId: "urgencyGradHigh",
    textClass: "text-amber-700 dark:text-amber-400",
  },
  {
    key: "medium",
    urgency: "Medium",
    code: "P2",
    color: "#3B82F6",
    gradientId: "urgencyGradMedium",
    textClass: "text-blue-700 dark:text-blue-400",
  },
  {
    key: "low",
    urgency: "Low",
    code: "P3",
    color: "#94A3B8",
    gradientId: "urgencyGradLow",
    textClass: "text-slate-600 dark:text-slate-400",
  },
];

// Bottom-to-top stacking order so Critical sits prominently at the top or base cleanly:
// Base = Low -> Medium -> High -> Critical (top ridge highlights P0 spikes immediately).
const STACK_ORDER: UrgencySeriesConfig[] = [...URGENCY_SERIES].reverse();

export function UrgencyVolumeChart({
  data,
  activeUrgency = "All",
  onSelectUrgency,
  t,
}: UrgencyVolumeChartProps) {
  const [chartMode, setChartMode] = useState<ChartViewMode>("area");
  const [visibleSeries, setVisibleSeries] = useState<Record<Urgency, boolean>>({
    Critical: true,
    High: true,
    Medium: true,
    Low: true,
  });

  const labelForUrgency = (u: Urgency): string => {
    if (u === "Critical") return t.critical;
    if (u === "High") return t.high;
    if (u === "Medium") return t.medium;
    return t.low;
  };

  const toggleSeries = (urgency: Urgency) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [urgency]: !prev[urgency] };
      // Prevent turning off all four series simultaneously
      const anyVisible = Object.values(next).some(Boolean);
      return anyVisible ? next : prev;
    });
  };

  const totals = useMemo(() => {
    if (!data) {
      return { Critical: 0, High: 0, Medium: 0, Low: 0 };
    }
    if (data.totalsByUrgency) return data.totalsByUrgency;
    return data.points.reduce(
      (acc, pt) => ({
        Critical: acc.Critical + (pt.critical ?? 0),
        High: acc.High + (pt.high ?? 0),
        Medium: acc.Medium + (pt.medium ?? 0),
        Low: acc.Low + (pt.low ?? 0),
      }),
      { Critical: 0, High: 0, Medium: 0, Low: 0 },
    );
  }, [data]);

  if (!data) {
    return (
      <section
        aria-label={t.urgencyVolumeTitle}
        className="rounded-2xl bg-white dark:bg-[#131B26] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5"
      >
        <div className="h-44 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 animate-pulse" />
      </section>
    );
  }

  const renderTooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: ReadonlyArray<{ payload?: IntakeRatePoint }>;
  }) => {
    if (!active || !payload || payload.length === 0 || !payload[0]?.payload) return null;
    const point = payload[0].payload;
    return (
      <div className="rounded-xl bg-[#121720] text-white px-3.5 py-2.5 shadow-xl border border-white/10 text-[12px] min-w-[186px]">
        <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-white/10 font-mono text-[11px] tabular-nums">
          <span className="text-slate-300">{point.windowLabel}</span>
          <strong className="text-white">{point.total} total</strong>
        </div>
        <div className="space-y-1">
          {URGENCY_SERIES.map((cfg) => {
            if (!visibleSeries[cfg.urgency]) return null;
            const count = point[cfg.key] ?? 0;
            const pct = computeUrgencySharePct(count, point.total);
            return (
              <div
                key={cfg.urgency}
                className="flex items-center justify-between gap-4 tabular-nums"
              >
                <span className="inline-flex items-center gap-1.5 text-slate-200">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: cfg.color }}
                    aria-hidden="true"
                  />
                  <span>
                    {labelForUrgency(cfg.urgency)}{" "}
                    <span className="text-slate-400 font-mono text-[10.5px]">{cfg.code}</span>
                  </span>
                </span>
                <span className="font-mono font-semibold text-white">
                  {count} <span className="text-slate-400 font-normal text-[10.5px]">({pct}%)</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label={t.urgencyVolumeTitle}
      data-testid="urgency-volume-chart"
      className="rounded-2xl bg-white dark:bg-[#131B26] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Layers className="w-[18px] h-[18px] text-[#E54D3D] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              {t.urgencyVolumeTitle}
            </h2>
          </div>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
            {t.urgencyVolumeSubtitle}
          </p>
        </div>

        {/* Stacked Area / Hourly Bars Mode Switch */}
        <div
          className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-0.5 text-[11.5px] font-semibold shrink-0"
          role="group"
          aria-label="Chart visualization mode"
        >
          <button
            type="button"
            data-testid="urgency-chart-mode-area"
            aria-pressed={chartMode === "area"}
            onClick={() => setChartMode("area")}
            className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
              chartMode === "area"
                ? "bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {t.chartModeArea}
          </button>
          <button
            type="button"
            data-testid="urgency-chart-mode-bar"
            aria-pressed={chartMode === "bar"}
            onClick={() => setChartMode("bar")}
            className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
              chartMode === "bar"
                ? "bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {t.chartModeBar}
          </button>
        </div>
      </div>

      {/* 24-Hour Urgency Breakdown Strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-3 text-[12px] tabular-nums">
        {URGENCY_SERIES.map((cfg) => {
          const count = totals[cfg.urgency];
          const pct = computeUrgencySharePct(count, data.last24hTotal);
          const isVisible = visibleSeries[cfg.urgency];
          const isFocused = activeUrgency === cfg.urgency;
          return (
            <button
              key={cfg.urgency}
              type="button"
              data-testid={`urgency-series-toggle-${cfg.key}`}
              aria-pressed={isVisible}
              onClick={() => toggleSeries(cfg.urgency)}
              onDoubleClick={() =>
                onSelectUrgency?.(activeUrgency === cfg.urgency ? "All" : cfg.urgency)
              }
              title={`Toggle ${cfg.urgency} series (double-click to filter queue)`}
              className={`inline-flex items-center gap-1.5 transition-opacity whitespace-nowrap ${
                isVisible ? "opacity-100" : "opacity-40 line-through"
              } ${isFocused ? "underline underline-offset-4 decoration-2" : ""}`}
            >
              <span
                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: cfg.color }}
                aria-hidden="true"
              />
              <span className="text-slate-600 dark:text-slate-300 font-medium">
                {labelForUrgency(cfg.urgency)}
              </span>
              <strong className={`font-mono font-bold ${cfg.textClass}`}>{count}</strong>
              <span className="font-mono text-[10.5px] text-slate-600 dark:text-slate-400">
                ({pct}%)
              </span>
            </button>
          );
        })}
      </div>

      {/* Recharts 24-Hour Stacked Time-Series Chart */}
      <div className="h-[188px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          {chartMode === "area" ? (
            <AreaChart data={data.points} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <defs>
                {URGENCY_SERIES.map((cfg) => (
                  <linearGradient
                    key={cfg.gradientId}
                    id={cfg.gradientId}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor={cfg.color} stopOpacity={0.55} />
                    <stop offset="95%" stopColor={cfg.color} stopOpacity={0.08} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(148,163,184,0.22)"
                vertical={false}
              />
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
              <Tooltip content={renderTooltip} />
              {STACK_ORDER.map((cfg) =>
                visibleSeries[cfg.urgency] ? (
                  <Area
                    key={cfg.key}
                    type="monotone"
                    dataKey={cfg.key}
                    stackId="urgency"
                    name={labelForUrgency(cfg.urgency)}
                    stroke={cfg.color}
                    strokeWidth={1.75}
                    fill={`url(#${cfg.gradientId})`}
                    fillOpacity={1}
                    isAnimationActive={false}
                  />
                ) : null,
              )}
            </AreaChart>
          ) : (
            <BarChart
              data={data.points}
              margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
              barCategoryGap="22%"
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(148,163,184,0.22)"
                vertical={false}
              />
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
              <Tooltip content={renderTooltip} cursor={{ fill: "rgba(148,163,184,0.12)" }} />
              {STACK_ORDER.map((cfg) =>
                visibleSeries[cfg.urgency] ? (
                  <Bar
                    key={cfg.key}
                    dataKey={cfg.key}
                    stackId="urgency"
                    name={labelForUrgency(cfg.urgency)}
                    fill={cfg.color}
                    radius={cfg.urgency === "Critical" ? [3, 3, 0, 0] : [0, 0, 0, 0]}
                    isAnimationActive={false}
                  />
                ) : null,
              )}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Footer Peak P0 & Queue Sync Hint */}
      <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-500 dark:text-slate-400">
        <span className="tabular-nums">
          Peak P0 Critical:{" "}
          <strong className="font-mono font-bold text-[#B91C1C] dark:text-rose-400">
            {data.peakCriticalHourCount}/hr
          </strong>{" "}
          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
            ({data.peakCriticalHourLabel})
          </span>
        </span>
        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
          Click legend to isolate tier · {data.last24hTotal} reports / 24h
        </span>
      </div>
    </section>
  );
}
