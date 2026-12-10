import { useId } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Clock, Layers, MapPin, Plus, Search, ShieldAlert, Users } from "lucide-react";
import {
  priorityCodeForUrgency,
  type IncidentCluster,
  type QueueStats,
  type Urgency,
} from "../types/incident";
import type { UiDictionary } from "../i18n/translations";
import {
  computeRowStaggerDelay,
  filterIncidentClusters,
  getQueueLayoutConfig,
  type QueueFilterKey,
} from "../utils/queueLayout";

export type { QueueFilterKey };

interface IncidentQueueProps {
  clusters: IncidentCluster[];
  stats: QueueStats;
  filter: QueueFilterKey;
  onFilterChange: (next: QueueFilterKey) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectCluster: (cluster: IncidentCluster) => void;
  onOpenNewReport: () => void;
  t: UiDictionary;
  compact?: boolean;
}

const THUMBNAILS: Record<IncidentCluster["thumbnail_kind"], string> = {
  flood: "/src/assets/images/incident_flooded_house_1796741598952.jpg",
  ambulance: "/src/assets/images/incident_ambulance_response_1796741600354.jpg",
  coastal: "/src/assets/images/incident_coastal_surge_1796741603034.jpg",
  none: "/src/assets/images/incident_flooded_house_1796741598952.jpg",
};

function relativeTimeLabel(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

function tileStyleForUrgency(urgency: Urgency): {
  tileBg: string;
  tileText: string;
  rowBg: string;
  confText: string;
} {
  switch (urgency) {
    case "Critical":
      return {
        tileBg: "bg-[#FDE2E2] dark:bg-rose-950/75 dark:border dark:border-rose-500/30",
        tileText: "text-[#B91C1C] dark:text-rose-300",
        rowBg: "bg-[#FFF8F8] hover:bg-[#FFF2F2] dark:bg-rose-950/15 dark:hover:bg-rose-950/28",
        confText: "text-[#B91C1C] dark:text-rose-400",
      };
    case "High":
      return {
        tileBg: "bg-[#FDECD2] dark:bg-amber-950/70 dark:border dark:border-amber-500/30",
        tileText: "text-[#B45309] dark:text-amber-300",
        rowBg: "bg-[#FFFBF5] hover:bg-[#FEF5E7] dark:bg-amber-950/12 dark:hover:bg-amber-950/24",
        confText: "text-[#B45309] dark:text-amber-400",
      };
    case "Medium":
      return {
        tileBg: "bg-[#E0EEFE] dark:bg-blue-950/70 dark:border dark:border-blue-500/30",
        tileText: "text-[#1D4ED8] dark:text-blue-300",
        rowBg: "bg-white hover:bg-[#F7FAFF] dark:bg-[#111827] dark:hover:bg-slate-800/70",
        confText: "text-[#1D4ED8] dark:text-blue-400",
      };
    case "Low":
      return {
        tileBg: "bg-[#EDF1F5] dark:bg-slate-800 dark:border dark:border-slate-700",
        tileText: "text-slate-600 dark:text-slate-300",
        rowBg: "bg-white hover:bg-slate-50 dark:bg-[#111827] dark:hover:bg-slate-800/70",
        confText: "text-slate-600 dark:text-slate-400",
      };
  }
}

export function IncidentQueue({
  clusters,
  stats,
  filter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  onSelectCluster,
  onOpenNewReport,
  t,
  compact = false,
}: IncidentQueueProps) {
  const layoutGroupId = useId();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const animCfg = getQueueLayoutConfig(prefersReducedMotion);

  const filterTabs: Array<{ key: QueueFilterKey; label: string; count: number }> = [
    { key: "All", label: t.all, count: stats.total },
    { key: "NeedsVerification", label: t.needsVerification, count: stats.needs_verification },
    { key: "Critical", label: t.critical, count: stats.critical },
    { key: "High", label: t.high, count: stats.high },
    { key: "Medium", label: t.medium, count: stats.medium },
    { key: "Low", label: t.low, count: stats.low },
    { key: "Merged", label: t.mergedOnly, count: stats.merged_clusters },
  ];

  const { filtered, visibleItems } = filterIncidentClusters(clusters, filter, searchQuery, compact);

  return (
    <LayoutGroup id={layoutGroupId}>
      <section
        aria-label={t.incidentQueue}
        data-testid="incident-queue-section"
        data-active-filter={filter}
        className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden"
      >
        {/* Card Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Layers
              className="w-[18px] h-[18px] text-slate-800 dark:text-slate-200 shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-[17px] font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              {t.incidentQueue}
            </h2>
            <motion.span
              key={filtered.length}
              initial={prefersReducedMotion ? false : { opacity: 0.4, y: -3, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: animCfg.opacityDurationSec }}
              data-testid="incident-queue-count"
              className="font-mono text-[12px] text-slate-500 dark:text-slate-400 tabular-nums"
            >
              {filtered.length}
            </motion.span>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-56">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="w-full pl-9 pr-3 py-1.5 text-[13px] rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-400/20 focus:border-slate-400 dark:focus:border-slate-500"
              />
            </div>

            <button
              type="button"
              onClick={onOpenNewReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#121720] dark:bg-[#E54D3D] text-white text-[12.5px] font-medium hover:bg-slate-800 dark:hover:bg-[#CF3C2D] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.newReport}</span>
            </button>
          </div>
        </div>

        {/* Filter Tabs with Framer Motion Shared-Element Active Pill */}
        <div
          className="px-5 py-2.5 flex items-center gap-1.5 overflow-x-auto border-b border-slate-100 dark:border-slate-800"
          role="tablist"
          aria-label="Filter incidents"
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                data-testid={`queue-tab-${tab.key}`}
                aria-selected={active}
                onClick={() => onFilterChange(tab.key)}
                className={`relative px-3 py-1.5 rounded-xl text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  active
                    ? "text-white dark:text-slate-950"
                    : "bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="queue-active-tab-pill"
                    data-testid="queue-active-tab-indicator"
                    transition={animCfg.tabIndicatorTransition}
                    className="absolute inset-0 rounded-xl bg-[#121720] dark:bg-slate-100 shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  {tab.label} ({tab.count})
                </span>
              </button>
            );
          })}
          {stats.rejected > 0 && (
            <button
              type="button"
              role="tab"
              data-testid="queue-tab-Rejected"
              aria-selected={filter === "Rejected"}
              onClick={() => onFilterChange("Rejected")}
              className={`relative px-3 py-1.5 rounded-xl text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                filter === "Rejected"
                  ? "text-white dark:text-slate-950"
                  : "bg-slate-100/80 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {filter === "Rejected" && (
                <motion.span
                  layoutId="queue-active-tab-pill"
                  data-testid="queue-active-tab-indicator"
                  transition={animCfg.tabIndicatorTransition}
                  className="absolute inset-0 rounded-xl bg-[#121720] dark:bg-slate-100 shadow-xs"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">
                {t.rejected} ({stats.rejected})
              </span>
            </button>
          )}
        </div>

        {/* Queue Rows with Framer Motion Layout Reflow */}
        <div
          data-testid="incident-queue-list"
          className="relative overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {visibleItems.length === 0 ? (
              <motion.div
                key="empty-state"
                layout="position"
                initial={{ opacity: 0, y: animCfg.enterOffsetY }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{
                  layout: animCfg.layoutTransition,
                  opacity: { duration: animCfg.opacityDurationSec },
                  y: { duration: animCfg.opacityDurationSec },
                }}
                className="px-6 py-12 text-center"
              >
                <p className="text-[14px] font-medium text-slate-700 dark:text-slate-200">
                  No incidents match the active filter.
                </p>
                <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">
                  Clear your search filter or submit a new citizen distress report to triage.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onFilterChange("All");
                    onSearchChange("");
                  }}
                  className="mt-4 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-[12.5px] font-medium hover:bg-slate-800 dark:hover:bg-white transition-colors"
                >
                  Show All Incidents
                </button>
              </motion.div>
            ) : (
              visibleItems.map((cluster, index) => {
                const style = tileStyleForUrgency(cluster.urgency);
                const code = priorityCodeForUrgency(cluster.urgency);
                const needsVerify = cluster.verification_status === "needs_verification";
                const actionLabel = needsVerify
                  ? t.verify
                  : cluster.urgency === "High"
                    ? t.review
                    : t.view;
                const enterDelay = computeRowStaggerDelay(index, animCfg);

                return (
                  <motion.article
                    key={cluster.id}
                    layout="position"
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: animCfg.enterOffsetY, scale: 0.99 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : {
                            opacity: 0,
                            scale: 0.985,
                            transition: { duration: 0.15, ease: "easeOut" },
                          }
                    }
                    transition={{
                      layout: animCfg.layoutTransition,
                      opacity: { duration: animCfg.opacityDurationSec, delay: enterDelay },
                      y: {
                        duration: animCfg.opacityDurationSec + 0.04,
                        delay: enterDelay,
                        ease: [0.16, 1, 0.3, 1],
                      },
                      scale: { duration: animCfg.opacityDurationSec, delay: enterDelay },
                    }}
                    data-testid={`incident-row-${cluster.id}`}
                    data-row-urgency={cluster.urgency}
                    className={`px-4 sm:px-5 py-3.5 transition-colors ${style.rowBg}`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                      {/* Left P0/P1/P2/P3 Priority Tile */}
                      <div
                        className={`w-14 h-14 rounded-xl flex flex-col items-center justify-center shrink-0 ${style.tileBg}`}
                      >
                        <span
                          className={`font-display text-[15px] font-extrabold leading-none tabular-nums ${style.tileText}`}
                        >
                          {code}
                        </span>
                        <span
                          className={`mt-1 text-[10.5px] font-semibold leading-none ${style.tileText}`}
                        >
                          {
                            t[
                              cluster.urgency.toLowerCase() as
                                "critical" | "high" | "medium" | "low"
                            ]
                          }
                        </span>
                      </div>

                      {/* Center Main Summary & Metadata */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-display text-[14.5px] font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                            {cluster.headline}
                          </h3>
                        </div>

                        {/* Clean Unboxed Typographic Metadata */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-slate-600 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                            <MapPin
                              className="w-3.5 h-3.5 text-slate-400 shrink-0"
                              aria-hidden="true"
                            />
                            {cluster.location ? (
                              <span>{cluster.location}</span>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-400 font-semibold">
                                {t.unknownLocation}
                              </span>
                            )}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums text-slate-500 dark:text-slate-400">
                            <Clock
                              className="w-3.5 h-3.5 text-slate-400 shrink-0"
                              aria-hidden="true"
                            />
                            {relativeTimeLabel(cluster.created_at)}
                          </span>
                          {cluster.people_count !== null && (
                            <>
                              <span
                                className="text-slate-300 dark:text-slate-600"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 tabular-nums text-slate-700 dark:text-slate-200">
                                <Users
                                  className="w-3.5 h-3.5 text-slate-400 shrink-0"
                                  aria-hidden="true"
                                />
                                {cluster.people_count} {t.people}
                              </span>
                            </>
                          )}
                          {cluster.injuries && (
                            <>
                              <span
                                className="text-slate-300 dark:text-slate-600"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="font-semibold text-[#DC2626] dark:text-rose-400">
                                {cluster.injuries}
                              </span>
                            </>
                          )}
                          {cluster.report_count > 1 && (
                            <>
                              <span
                                className="text-slate-300 dark:text-slate-600"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="font-mono text-[11.5px] font-semibold text-indigo-700 dark:text-indigo-400 tabular-nums">
                                {cluster.report_count} {t.mergedReports}
                              </span>
                            </>
                          )}
                          {cluster.audit.pii_entities_masked > 0 && (
                            <>
                              <span
                                className="text-slate-300 dark:text-slate-600"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {cluster.audit.pii_entities_masked} PII masked
                              </span>
                            </>
                          )}
                          {cluster.audit.pipeline_mode === "deterministic-fallback" && (
                            <>
                              <span
                                className="text-slate-300 dark:text-slate-600"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                Fallback Mode
                              </span>
                            </>
                          )}
                        </div>

                        {/* Explainable Reason (Always Visible) */}
                        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-[12px] text-slate-600 dark:text-slate-300">
                          <span
                            className={`font-mono font-semibold tabular-nums ${style.confText}`}
                          >
                            {t.confidence}: {cluster.confidence.toFixed(2)}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            <strong className="font-medium text-slate-800 dark:text-slate-100">
                              {t.reason}:
                            </strong>{" "}
                            {cluster.reason}
                          </span>
                        </div>

                        {needsVerify && (
                          <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-amber-800 dark:text-amber-300">
                            <ShieldAlert
                              className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {t.needsVerification}
                              {cluster.verification_reasons[0]
                                ? ` — ${cluster.verification_reasons[0]}`
                                : ""}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Right Documentary Thumbnail + Action CTA */}
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <img
                          src={THUMBNAILS[cluster.thumbnail_kind]}
                          alt={`Field reference for ${cluster.location ?? "unlocated incident"}`}
                          referrerPolicy="no-referrer"
                          className="hidden md:block w-[72px] h-[52px] rounded-xl object-cover border border-slate-200/80 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => onSelectCluster(cluster)}
                          aria-label={`${actionLabel} incident ${cluster.headline.slice(0, 40)}`}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            needsVerify || cluster.urgency === "Critical"
                              ? "bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white"
                              : "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                          }`}
                        >
                          <span>{actionLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </motion.article>
                );
              })
            )}
          </AnimatePresence>
        </div>
      </section>
    </LayoutGroup>
  );
}
