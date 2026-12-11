import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Edit3,
  MapPin,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { priorityCodeForUrgency, type IncidentCluster, type Urgency } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";
import { useModalFocusTrap } from "../hooks/useModalFocusTrap";

interface IncidentDetailDrawerProps {
  cluster: IncidentCluster | null;
  onClose: () => void;
  onVerify: (params: {
    id: string;
    action: "confirm" | "edit" | "reject" | "resolve" | "reopen";
    edits?: {
      location?: string | null;
      people_count?: number | null;
      injuries?: string | null;
      urgency?: Urgency;
      location_verified?: boolean;
    };
    note?: string;
  }) => Promise<void>;
  onApprovePlan: (id: string, approved: boolean) => Promise<void>;
  t: UiDictionary;
}

export function IncidentDetailDrawer({
  cluster,
  onClose,
  onVerify,
  onApprovePlan,
  t,
}: IncidentDetailDrawerProps) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [traceOpen, setTraceOpen] = useState(true);

  const [editLocation, setEditLocation] = useState("");
  const [editPeople, setEditPeople] = useState("");
  const [editInjuries, setEditInjuries] = useState("");
  const [editUrgency, setEditUrgency] = useState<Urgency>("High");
  const [editNote, setEditNote] = useState("");

  // Reset the edit form when a different incident is opened. Keyed on the
  // cluster id (not object identity) so background refreshes don't wipe
  // in-progress operator edits. Render-phase adjustment per React docs.
  const [prevClusterId, setPrevClusterId] = useState<string | null>(null);
  if (cluster && cluster.id !== prevClusterId) {
    setPrevClusterId(cluster.id);
    setEditing(false);
    setEditLocation(cluster.location ?? "");
    setEditPeople(cluster.people_count !== null ? String(cluster.people_count) : "");
    setEditInjuries(cluster.injuries ?? "");
    setEditUrgency(cluster.urgency);
    setEditNote("");
  }

  const panelRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap({
    open: Boolean(cluster),
    onClose,
    containerRef: panelRef,
  });

  if (!cluster) return null;

  const handleAction = async (action: "confirm" | "edit" | "reject" | "resolve" | "reopen") => {
    setBusy(true);
    try {
      if (action === "edit") {
        const parsedPeople =
          editPeople.trim() === "" ? null : Number.parseInt(editPeople.trim(), 10);
        await onVerify({
          id: cluster.id,
          action: "edit",
          edits: {
            location: editLocation.trim() || null,
            people_count:
              parsedPeople !== null && Number.isFinite(parsedPeople) && parsedPeople >= 1
                ? parsedPeople
                : null,
            injuries: editInjuries.trim() || null,
            urgency: editUrgency,
            location_verified: Boolean(editLocation.trim()),
          },
          note: editNote.trim() || undefined,
        });
        setEditing(false);
      } else {
        await onVerify({
          id: cluster.id,
          action,
          note: editNote.trim() || undefined,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePlanToggle = async () => {
    setBusy(true);
    try {
      await onApprovePlan(cluster.id, !cluster.plan_approved);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-incident-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-xl bg-white dark:bg-[#111827] h-full shadow-2xl flex flex-col overflow-hidden border-l border-slate-200 dark:border-slate-800 focus:outline-none"
      >
        {/* Top Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/70">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono text-slate-600 dark:text-slate-400">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {priorityCodeForUrgency(cluster.urgency)} · {cluster.urgency}
              </span>
              <span aria-hidden="true">/</span>
              <span className="tabular-nums">Score {cluster.priority_score}</span>
              <span aria-hidden="true">/</span>
              <span className="tabular-nums">{Math.round(cluster.confidence * 100)}% conf</span>
              <span aria-hidden="true">/</span>
              <span>
                {cluster.audit.pipeline_mode === "gemini-multi-agent"
                  ? `Gemini ${cluster.audit.prompt_version}`
                  : "Fallback Mode"}
              </span>
            </div>
            <h2
              id="drawer-incident-title"
              className="mt-1 font-display text-[17px] font-bold text-slate-900 dark:text-slate-100 leading-snug"
            >
              {cluster.headline}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close incident details"
            className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Explainable Reason */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-800 p-4">
            <div className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
              {t.reason}
            </div>
            <p className="mt-1 text-[13.5px] text-slate-900 dark:text-slate-100 leading-relaxed">
              {cluster.reason}
            </p>
          </div>

          {/* Human Verification Gate */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {cluster.verification_status === "needs_verification" ? (
                  <ShieldAlert
                    className="w-4 h-4 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                ) : cluster.verification_status === "rejected" ? (
                  <XCircle
                    className="w-4 h-4 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldCheck
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                )}
                <h3 className="font-display text-[14px] font-bold text-slate-900 dark:text-slate-100">
                  Human Verification Status:{" "}
                  <span className="capitalize">
                    {cluster.verification_status.replace("_", " ")}
                  </span>
                </h3>
              </div>
            </div>

            {cluster.verification_reasons.length > 0 && (
              <ul className="space-y-1 text-[12.5px] text-amber-900 dark:text-amber-200 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-500/30 rounded-lg px-3 py-2">
                {cluster.verification_reasons.map((vr, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <AlertTriangle
                      className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{vr}</span>
                  </li>
                ))}
              </ul>
            )}

            {/* Inline Edit Form */}
            {editing ? (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="edit-location"
                      className="block text-[12px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Verified Location
                    </label>
                    <input
                      id="edit-location"
                      type="text"
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                      placeholder="e.g. Haldia Station, Contai, Uluberia"
                      className="w-full px-3 py-2 text-[13px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-urgency"
                      className="block text-[12px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Urgency Priority
                    </label>
                    <select
                      id="edit-urgency"
                      value={editUrgency}
                      onChange={(e) => setEditUrgency(e.target.value as Urgency)}
                      className="w-full px-3 py-2 text-[13px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      <option value="Critical">Critical (P0)</option>
                      <option value="High">High (P1)</option>
                      <option value="Medium">Medium (P2)</option>
                      <option value="Low">Low (P3)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="edit-people"
                      className="block text-[12px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      People Count
                    </label>
                    <input
                      id="edit-people"
                      type="number"
                      min={1}
                      value={editPeople}
                      onChange={(e) => setEditPeople(e.target.value)}
                      placeholder="Unknown"
                      className="w-full px-3 py-2 text-[13px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-injuries"
                      className="block text-[12px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Injuries
                    </label>
                    <input
                      id="edit-injuries"
                      type="text"
                      value={editInjuries}
                      onChange={(e) => setEditInjuries(e.target.value)}
                      placeholder="None stated"
                      className="w-full px-3 py-2 text-[13px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="edit-note"
                    className="block text-[12px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Operator Verification Note
                  </label>
                  <input
                    id="edit-note"
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Confirmed via ward callback..."
                    className="w-full px-3 py-2 text-[13px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAction("edit")}
                    className="px-4 py-2 rounded-xl bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950 text-[12.5px] font-semibold hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50"
                  >
                    Save Verified Edits
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setEditing(false)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[12.5px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {cluster.verification_status !== "resolved" &&
                  cluster.verification_status !== "rejected" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction("confirm")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-[12.5px] font-semibold hover:bg-emerald-700 transition-colors disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>{t.confirmAction}</span>
                    </button>
                  )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[12.5px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.editAction}</span>
                </button>
                {cluster.verification_status !== "resolved" &&
                cluster.verification_status !== "rejected" ? (
                  <>
                    <button
                      type="button"
                      data-testid="resolve-incident-btn"
                      disabled={busy}
                      onClick={() => handleAction("resolve")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-500/30 text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/40 text-[12.5px] font-semibold hover:bg-sky-100 dark:hover:bg-sky-950/70 transition-colors disabled:opacity-50"
                    >
                      <CheckCheck className="w-4 h-4" aria-hidden="true" />
                      <span>Resolve</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction("reject")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 text-[12.5px] font-semibold hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      <span>{t.rejectAction}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid="reopen-incident-btn"
                    disabled={busy}
                    onClick={() => handleAction("reopen")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 text-[12.5px] font-semibold hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reopen Incident</span>
                  </button>
                )}
              </div>
            )}
          </div>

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
                <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">
                  Verbatim Evidence
                </dt>
                <dd className="mt-0.5 font-mono text-[12px] text-slate-700 dark:text-slate-300">
                  {cluster.location_evidence
                    ? `"${cluster.location_evidence}"`
                    : "null (withheld from map)"}
                </dd>
              </div>
              <div>
                <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">
                  People Reported
                </dt>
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
                onClick={handlePlanToggle}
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
              onClick={() => setTraceOpen((v) => !v)}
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
                      <div
                        data-testid="operator-audit-diffs"
                        className="flex flex-wrap gap-1.5 pt-0.5"
                      >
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
        </div>
      </div>
    </div>
  );
}
