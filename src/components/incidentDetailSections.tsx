import { CheckCircle2, ChevronDown, ChevronUp, Cpu, MapPin } from "lucide-react";
import type { IncidentCluster } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";

interface IncidentDetailBodyProps {
  cluster: IncidentCluster;
  t: UiDictionary;
  busy: boolean;
  traceOpen: boolean;
  onToggleTrace: () => void;
  onPlanToggle: () => void;
}

/**
 * Lower sections of the incident detail drawer: extracted facts grid,
 * suggested-resources approval, masked source messages, pipeline trace, and
 * the operator audit history. Split out of IncidentDetailDrawer so the drawer
 * component stays focused on edit state and verification actions.
 */
export function IncidentDetailBody({
  cluster,
  t,
  busy,
  traceOpen,
  onToggleTrace,
  onPlanToggle,
}: IncidentDetailBodyProps) {
  return (
    <>
      {/* Extracted Facts Grid */}
      <div>
        <h3 className="font-display text-[13.5px] font-bold text-slate-900 dark:text-slate-100 mb-2.5">
          Extracted Structured Facts
        </h3>
        <dl className="grid grid-cols-2 gap-3 text-[13px] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 bg-white dark:bg-slate-900/50">
          <div>
            <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">Language</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {cluster.language}
            </dd>
          </div>
          <div>
            <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">Location</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>{cluster.location ?? t.unknownLocation}</span>
            </dd>
          </div>
          <div>
            <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">Verbatim Evidence</dt>
            <dd className="mt-0.5 font-mono text-[12px] text-slate-700 dark:text-slate-300">
              {cluster.location_evidence
                ? `"${cluster.location_evidence}"`
                : "null (withheld from map)"}
            </dd>
          </div>
          <div>
            <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">People Reported</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 tabular-nums">
              {cluster.people_count ?? "Unknown (not stated)"}
            </dd>
          </div>
          <div>
            <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">Injuries</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {cluster.injuries ?? "None stated"}
            </dd>
          </div>
          <div>
            <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">
              Resources Requested
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {cluster.resources_needed.length > 0
                ? cluster.resources_needed.join(", ")
                : "Pending assessment"}
            </dd>
          </div>
        </dl>
      </div>

      {cluster.audit.visual_hazard_summary && (
        <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-500/30 p-3.5 text-[12.5px]">
          <div className="font-display font-bold text-sky-950 dark:text-sky-200 text-[12.5px]">
            Gemini Vision Field Photo Inspection (Location Never Inferred From Image)
          </div>
          <p className="mt-1 text-sky-900 dark:text-sky-300 leading-relaxed">
            {cluster.audit.visual_hazard_summary}
          </p>
        </div>
      )}

      {/* Priority-Ordered Suggested Resources (Never Auto-Dispatch) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-[14px] font-bold text-slate-900 dark:text-slate-100">
              {t.suggestedResourcesTitle}
            </h3>
            <p className="text-[11.5px] font-medium text-amber-800 dark:text-amber-300 mt-0.5">
              {t.suggestionOnlyBadge}
            </p>
          </div>
          <button
            type="button"
            disabled={busy || cluster.verification_status === "rejected"}
            onClick={onPlanToggle}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12px] font-semibold transition-colors disabled:opacity-50 ${
              cluster.plan_approved
                ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100"
                : "bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{cluster.plan_approved ? t.planApproved : t.approvePlan}</span>
          </button>
        </div>

        <ol className="space-y-2.5">
          {cluster.suggested_resources.map((item) => (
            <li
              key={item.rank}
              className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5"
            >
              <span className="font-mono text-[12px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                0{item.rank}.
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                  {item.team_or_resource}
                </div>
                <p className="text-[12px] text-slate-600 dark:text-slate-400 mt-0.5">
                  {item.rationale}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* PII-Masked Source Citizen Messages */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-display text-[13.5px] font-bold text-slate-900 dark:text-slate-100">
            PII-Masked Source Reports ({cluster.source_messages.length})
          </h3>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {cluster.audit.pii_entities_masked} PII redacted
          </span>
        </div>
        <div className="space-y-2">
          {cluster.source_messages.map((msg) => (
            <div
              key={msg.id}
              className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3 text-[12.5px]"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {msg.source_channel}
                </span>
                <span className="font-mono tabular-nums">
                  {new Date(msg.received_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <p className="text-slate-800 dark:text-slate-200 font-mono text-[12px] leading-relaxed break-words">
                {msg.masked_text}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Collapsible 5-Agent Pipeline Trace */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={onToggleTrace}
          aria-expanded={traceOpen}
          className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between text-left"
        >
          <span className="flex items-center gap-2 font-display text-[13.5px] font-bold text-slate-900 dark:text-slate-100">
            <Cpu className="w-4 h-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
            <span>{t.agentTraceTitle}</span>
          </span>
          {traceOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>

        {traceOpen && (
          <div className="p-4 divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-[#111827]">
            {cluster.audit.agent_trace.map((step, idx) => (
              <div key={`${step.agent}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {step.agent_ref ?? `${step.agent}@${step.version}`}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {step.duration_ms}ms
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-slate-600 dark:text-slate-400">
                  {step.summary}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Operator Audit History */}
      {cluster.operator_actions.length > 0 && (
        <div>
          <h3 className="font-display text-[13px] font-bold text-slate-900 dark:text-slate-100 mb-2">
            Operator Audit Trail
          </h3>
          <ul className="space-y-1.5 text-[12px] text-slate-600 dark:text-slate-300">
            {cluster.operator_actions.map((act) => (
              <li
                key={act.id}
                className="bg-slate-50 dark:bg-slate-900/70 rounded-lg px-3 py-2 border border-slate-100 dark:border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <strong className="capitalize text-slate-800 dark:text-slate-100">
                      {act.action_type.replace("_", " ")}:
                    </strong>{" "}
                    {act.note}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {new Date(act.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                {act.diffs && act.diffs.length > 0 && (
                  <div data-testid="operator-audit-diffs" className="flex flex-wrap gap-1.5 pt-0.5">
                    {act.diffs.map((d, dIdx) => (
                      <span
                        key={`${act.id}-${d.field}-${dIdx}`}
                        className="inline-flex items-center gap-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-200"
                      >
                        <span className="text-slate-500 dark:text-slate-400">{d.field}:</span>
                        <span className="line-through text-rose-700 dark:text-rose-400">
                          {d.before ?? "∅"}
                        </span>
                        <span aria-hidden="true">→</span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {d.after ?? "∅"}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
