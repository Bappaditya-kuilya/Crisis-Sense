import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { QueueStats, Urgency } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";

interface KpiStripProps {
  stats: QueueStats;
  activeUrgency: Urgency | "All";
  onSelectUrgency: (u: Urgency | "All") => void;
  t: UiDictionary;
}

function Sparkline({ color, points }: { color: string; points: string }) {
  return (
    <svg viewBox="0 0 64 24" className="w-16 h-6 shrink-0" fill="none" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function KpiStrip({ stats, activeUrgency, onSelectUrgency, t }: KpiStripProps) {
  const cards: Array<{
    key: Urgency;
    label: string;
    value: number;
    subtext: string;
    bg: string;
    ring: string;
    iconBg: string;
    iconColor: string;
    sparkColor: string;
    sparkPoints: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "Critical",
      label: t.critical,
      value: stats.critical,
      subtext: stats.needs_verification > 0 ? `${stats.needs_verification} pending` : "P0",
      bg: "bg-gradient-to-br from-[#FFF5F5] to-[#FDECEC] dark:from-[#26161B] dark:to-[#1C1217]",
      ring:
        activeUrgency === "Critical"
          ? "ring-2 ring-[#DC2626]"
          : "ring-1 ring-[#F8D7D7] dark:ring-rose-900/60",
      iconBg: "bg-[#DC2626]/12 dark:bg-rose-500/15",
      iconColor: "text-[#DC2626] dark:text-rose-400",
      sparkColor: "#E54D3D",
      sparkPoints: "2,20 14,17 26,18 38,11 50,13 62,5",
      Icon: AlertTriangle,
    },
    {
      key: "High",
      label: t.high,
      value: stats.high,
      subtext: "P1",
      bg: "bg-gradient-to-br from-[#FFF9F2] to-[#FEF1E2] dark:from-[#261E14] dark:to-[#1C1710]",
      ring:
        activeUrgency === "High"
          ? "ring-2 ring-[#D97706]"
          : "ring-1 ring-[#FDE2C4] dark:ring-amber-900/60",
      iconBg: "bg-[#D97706]/12 dark:bg-amber-500/15",
      iconColor: "text-[#D97706] dark:text-amber-400",
      sparkColor: "#F59E0B",
      sparkPoints: "2,18 16,15 28,16 40,12 52,9 62,6",
      Icon: AlertCircle,
    },
    {
      key: "Medium",
      label: t.medium,
      value: stats.medium,
      subtext: "P2",
      bg: "bg-gradient-to-br from-[#F4F9FF] to-[#EBF3FE] dark:from-[#131F2F] dark:to-[#101926]",
      ring:
        activeUrgency === "Medium"
          ? "ring-2 ring-[#2563EB]"
          : "ring-1 ring-[#D7E6FD] dark:ring-blue-900/60",
      iconBg: "bg-[#2563EB]/12 dark:bg-blue-500/15",
      iconColor: "text-[#2563EB] dark:text-blue-400",
      sparkColor: "#3B82F6",
      sparkPoints: "2,19 15,16 28,14 40,15 52,11 62,8",
      Icon: Info,
    },
    {
      key: "Low",
      label: t.low,
      value: stats.low,
      subtext: "P3",
      bg: "bg-gradient-to-br from-[#F8FAFC] to-[#EEF2F6] dark:from-[#151D29] dark:to-[#111824]",
      ring:
        activeUrgency === "Low"
          ? "ring-2 ring-[#475569]"
          : "ring-1 ring-[#E2E8F0] dark:ring-slate-800",
      iconBg: "bg-slate-600/12 dark:bg-slate-500/20",
      iconColor: "text-slate-600 dark:text-slate-300",
      sparkColor: "#94A3B8",
      sparkPoints: "2,17 16,16 28,15 40,16 52,13 62,12",
      Icon: CheckCircle2,
    },
  ];

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
      {cards.map((card) => {
        const Icon = card.Icon;
        const isSelected = activeUrgency === card.key;
        return (
          <button
            key={card.key}
            type="button"
            onClick={() => onSelectUrgency(isSelected ? "All" : card.key)}
            aria-pressed={isSelected}
            className={`group text-left rounded-2xl px-4 py-3.5 transition-all duration-150 ${card.bg} ${card.ring} hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-slate-200`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}
                >
                  <Icon className={`w-[18px] h-[18px] ${card.iconColor}`} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-[22px] font-bold tracking-tight text-slate-900 dark:text-slate-50 tabular-nums leading-none">
                    {card.value}
                  </div>
                  <div className="mt-1 text-[12.5px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {card.label}
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-end justify-between self-stretch shrink-0">
                <span className="font-mono text-[10.5px] font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                  {card.subtext}
                </span>
                <Sparkline color={card.sparkColor} points={card.sparkPoints} />
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
