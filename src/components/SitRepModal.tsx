import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  MapPinOff,
  ShieldCheck,
  X,
} from "lucide-react";
import type { SitRepSummary } from "../utils/sitrep";
import { useModalFocusTrap } from "../hooks/useModalFocusTrap";

interface SitRepModalProps {
  sitrep: SitRepSummary | null;
  loading?: boolean;
  onClose: () => void;
  onDownloadMarkdown: (sitrep: SitRepSummary) => void;
}

export function SitRepModal({
  sitrep,
  loading = false,
  onClose,
  onDownloadMarkdown,
}: SitRepModalProps) {
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap({
    open: true,
    onClose,
    containerRef: dialogRef,
  });

  const handleCopy = async () => {
    if (!sitrep) return;
    try {
      await navigator.clipboard.writeText(sitrep.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked in headless context
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Emergency Command Situation Report"
      data-testid="sitrep-modal"
    >
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#121720] text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E54D3D]/20 border border-[#E54D3D]/40 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[16px] font-bold leading-tight truncate">
                District Command Situation Report (SitRep)
              </h2>
              <p className="text-[12px] text-slate-300 font-mono truncate mt-0.5">
                {sitrep
                  ? `${sitrep.district} · Generated ${new Date(sitrep.generated_at).toLocaleTimeString()}`
                  : "Generating NDMA/NDRF structured operational brief..."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close SitRep brief"
            className="p-2 rounded-lg bg-white/10 text-slate-200 hover:bg-white/20 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading || !sitrep ? (
            <div className="space-y-3 py-8">
              <div className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-32 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : (
            <>
              {/* Suggestion-only guardrail banner */}
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-500/30 px-4 py-2.5 flex items-center gap-2.5 text-[12.5px] font-medium text-amber-950 dark:text-amber-200">
                <ShieldCheck
                  className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Suggestion-only decision support brief — human incident commander approval is
                  required before any field unit dispatch.
                </span>
              </div>

              {/* Executive Snapshot Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5">
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 font-medium">
                    Active Clusters
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {sitrep.total_active_incidents}
                  </div>
                  <div className="text-[11px] text-rose-700 dark:text-rose-400 font-mono font-semibold mt-0.5 tabular-nums">
                    {sitrep.critical_count} P0 · {sitrep.high_count} P1
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5">
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 font-medium">
                    Citizens Reported
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {sitrep.total_estimated_affected}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Grounded counts only
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5">
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 font-medium">
                    Verified Map Pins
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {sitrep.verified_pins_count}
                  </div>
                  <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5 tabular-nums">
                    {sitrep.withheld_unlocated_count} withheld
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5">
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 font-medium">
                    Safety Guardrails
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {sitrep.pii_entities_masked_total}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    PII masked · {sitrep.injections_blocked_total} inj blocked
                  </div>
                </div>
              </div>

              {/* Priority P0 / P1 Hotspots */}
              <div>
                <h3 className="font-display text-[14px] font-bold text-slate-900 dark:text-slate-100 mb-2.5 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
                  <span>
                    Priority P0 / P1 Operational Hotspots ({sitrep.critical_hotspots.length})
                  </span>
                </h3>
                {sitrep.critical_hotspots.length === 0 ? (
                  <p className="text-[13px] text-slate-500 dark:text-slate-400">
                    No Critical or High incidents active.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                    {sitrep.critical_hotspots.map((h) => (
                      <div
                        key={h.id}
                        className="px-4 py-3 bg-white dark:bg-slate-900/60 text-[12.5px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            <span
                              className={
                                h.urgency === "Critical"
                                  ? "text-[#E54D3D] mr-1.5"
                                  : "text-amber-700 dark:text-amber-400 mr-1.5"
                              }
                            >
                              [{h.urgency.toUpperCase()}]
                            </span>
                            {h.location}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            Suggested: {h.suggested_resource}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-700 dark:text-slate-300">{h.headline}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Suggested Resource Allocation Rollup */}
              {sitrep.resource_rollup.length > 0 && (
                <div>
                  <h3 className="font-display text-[14px] font-bold text-slate-900 dark:text-slate-100 mb-2">
                    Suggested Resource Demand (Human Approval Mandatory)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {sitrep.resource_rollup.map((r) => (
                      <div
                        key={r.resource}
                        className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 text-[12.5px]"
                      >
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {r.resource}
                        </span>
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {r.incidents_needing} incident{r.incidents_needing === 1 ? "" : "s"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Unlocated Reports Requiring Callback */}
              {sitrep.unlocated_callbacks.length > 0 && (
                <div>
                  <h3 className="font-display text-[14px] font-bold text-slate-900 dark:text-slate-100 mb-2 flex items-center gap-1.5">
                    <MapPinOff
                      className="w-4 h-4 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    <span>
                      Unlocated Reports Requiring Callback ({sitrep.unlocated_callbacks.length})
                    </span>
                  </h3>
                  <div className="space-y-2">
                    {sitrep.unlocated_callbacks.map((u) => (
                      <div
                        key={u.id}
                        className="rounded-xl bg-amber-50/60 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-500/30 px-3.5 py-2.5 text-[12.5px] text-slate-800 dark:text-slate-200"
                      >
                        <span className="font-semibold text-amber-950 dark:text-amber-300">
                          [{u.urgency}]
                        </span>{" "}
                        {u.headline}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-[11.5px] font-mono text-slate-500 dark:text-slate-400">
            NDMA / NDRF Structured Brief · Markdown Ready
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!sitrep}
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[12.5px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              {copied ? (
                <>
                  <Check
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>Copied Brief</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Markdown</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!sitrep}
              onClick={() => sitrep && onDownloadMarkdown(sitrep)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950 text-[12.5px] font-semibold hover:bg-slate-800 dark:hover:bg-white transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download SitRep (.md)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
