import React, { useMemo, useState } from "react";
import {
  Ambulance,
  Building2,
  HeartPulse,
  LifeBuoy,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  Users,
} from "lucide-react";
import type {
  LiveReliefResource,
  LiveResourceOperationalStatus,
  RescueUnit,
  RescueUnitStatus,
} from "../types/incident";
import { computeOccupancyPct, type ReliefResourceType } from "../utils/reliefResources";

interface ResourcesBoardViewProps {
  resources: LiveReliefResource[];
  units: RescueUnit[];
  onUpdateResource: (params: {
    id: string;
    occupied_count?: number;
    status?: LiveResourceOperationalStatus;
  }) => Promise<void>;
  onUpdateUnit: (params: {
    id: string;
    status: RescueUnitStatus;
    assigned_location?: string | null;
  }) => Promise<void>;
}

export function ResourcesBoardView({
  resources,
  units,
  onUpdateResource,
  onUpdateUnit,
}: ResourcesBoardViewProps) {
  const [typeFilter, setTypeFilter] = useState<"all" | ReliefResourceType>("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredResources = useMemo(
    () => (typeFilter === "all" ? resources : resources.filter((r) => r.type === typeFilter)),
    [resources, typeFilter]
  );

  const totals = useMemo(() => {
    const cap = resources.reduce((sum, r) => sum + r.total_capacity, 0);
    const occ = resources.reduce((sum, r) => sum + r.occupied_count, 0);
    const standbyUnits = units.filter((u) => u.status === "Standby").length;
    const assignedUnits = units.filter((u) => u.status === "Assigned (Approved)").length;
    return { cap, occ, available: Math.max(0, cap - occ), standbyUnits, assignedUnits };
  }, [resources, units]);

  const adjustOccupancy = async (res: LiveReliefResource, delta: number) => {
    setBusyId(res.id);
    try {
      const next = Math.max(0, Math.min(res.total_capacity, res.occupied_count + delta));
      await onUpdateResource({ id: res.id, occupied_count: next });
    } finally {
      setBusyId(null);
    }
  };

  const changeResourceStatus = async (
    res: LiveReliefResource,
    status: LiveResourceOperationalStatus
  ) => {
    setBusyId(res.id);
    try {
      await onUpdateResource({ id: res.id, status });
    } finally {
      setBusyId(null);
    }
  };

  const changeUnitStatus = async (unit: RescueUnit, status: RescueUnitStatus) => {
    setBusyId(unit.id);
    try {
      await onUpdateUnit({
        id: unit.id,
        status,
        assigned_location:
          status === "Assigned (Approved)"
            ? unit.assigned_location || unit.home_base
            : null,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="resources-board-view">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Live Shelter Capacity &amp; Rescue Unit Readiness
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
            Track real-time hospital beds, cyclone shelter occupancy, supply staging, and human-approved rescue unit assignments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[12px] font-mono tabular-nums">
          <span className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 px-3 py-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
            {totals.available} Open Capacity
          </span>
          <span className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 px-3 py-1.5 text-slate-700 dark:text-slate-200 font-semibold">
            {totals.standbyUnits} Units Standby · {totals.assignedUnits} Approved
          </span>
        </div>
      </div>

      {/* Zero Auto-Dispatch Guardrail Banner */}
      <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-500/30 px-4 py-3 flex items-center gap-2.5 text-[12.5px] font-medium text-amber-950 dark:text-amber-200">
        <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
        <span>
          Human Commander Approval Mandatory — CrisisSense never auto-dispatches boats, ambulances, or field teams. Status changes below require explicit operator action.
        </span>
      </div>

      {/* Section 1: Shelters, Hospitals & Supply Depots */}
      <section aria-label="Shelter and Hospital Capacity" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-800 dark:text-slate-200" aria-hidden="true" />
            <h2 className="font-display text-[17px] font-bold text-slate-900 dark:text-slate-100">
              Hospitals, Cyclone Shelters &amp; Supply Depots ({filteredResources.length})
            </h2>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: "all", label: "All" },
                { id: "hospital", label: "Hospitals" },
                { id: "shelter", label: "Shelters" },
                { id: "supply", label: "Supplies" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold transition-colors ${
                  typeFilter === f.id
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredResources.map((res) => {
            const pct = computeOccupancyPct(res.occupied_count, res.total_capacity);
            const available = Math.max(0, res.total_capacity - res.occupied_count);
            const barColor =
              pct >= 95
                ? "bg-rose-500"
                : pct >= 80
                  ? "bg-amber-500"
                  : "bg-emerald-500";
            const Icon =
              res.type === "hospital"
                ? HeartPulse
                : res.type === "shelter"
                  ? Users
                  : Package;

            return (
              <article
                key={res.id}
                data-testid={`resource-card-${res.id}`}
                className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 text-[#E54D3D] shrink-0" aria-hidden="true" />
                      <h3 className="font-display text-[14.5px] font-bold text-slate-900 dark:text-slate-100 leading-snug truncate">
                        {res.name}
                      </h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold shrink-0 ${
                        res.status === "Full"
                          ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                          : res.status === "Near Capacity"
                            ? "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                            : res.status === "Standby"
                              ? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                              : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300"
                      }`}
                    >
                      {res.status}
                    </span>
                  </div>

                  <p className="text-[12px] text-slate-600 dark:text-slate-400">
                    {res.suppliesSummary}
                  </p>

                  {/* Live Occupancy Meter */}
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[11.5px] font-mono tabular-nums">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {res.occupied_count} / {res.total_capacity} occupied ({pct}%)
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {available} open
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Live Operator Capacity Adjustment Controls */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busyId === res.id || res.occupied_count <= 0}
                      onClick={() => adjustOccupancy(res, -10)}
                      aria-label={`Decrease occupancy at ${res.name} by 10`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11.5px] font-mono font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
                    >
                      <Minus className="w-3 h-3" />
                      <span>10</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === res.id || res.occupied_count >= res.total_capacity}
                      onClick={() => adjustOccupancy(res, 10)}
                      aria-label={`Increase occupancy at ${res.name} by 10`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11.5px] font-mono font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                      <span>10</span>
                    </button>
                  </div>

                  <select
                    aria-label={`Operational status for ${res.name}`}
                    value={res.status}
                    disabled={busyId === res.id}
                    onChange={(e) =>
                      changeResourceStatus(res, e.target.value as LiveResourceOperationalStatus)
                    }
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="Operational">Operational</option>
                    <option value="Near Capacity">Near Capacity</option>
                    <option value="Full">Full</option>
                    <option value="Standby">Standby</option>
                  </select>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 2: Rescue Unit Readiness Tracker */}
      <section aria-label="Rescue Unit Readiness Board" className="space-y-3.5">
        <div className="flex items-center gap-2">
          <LifeBuoy className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
          <h2 className="font-display text-[17px] font-bold text-slate-900 dark:text-slate-100">
            Rescue Unit Readiness Board ({units.length})
          </h2>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[12px]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Callsign</th>
                  <th className="px-4 py-3 font-semibold">Unit Type</th>
                  <th className="px-4 py-3 font-semibold">Staging Base</th>
                  <th className="px-4 py-3 font-semibold">Crew</th>
                  <th className="px-4 py-3 font-semibold">Human-Approved Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {units.map((unit) => (
                  <tr key={unit.id} data-testid={`unit-row-${unit.id}`}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Ambulance className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                        {unit.callsign}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {unit.unit_type}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {unit.home_base}
                      {unit.assigned_location && unit.status === "Assigned (Approved)" && (
                        <span className="block text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                          Assigned: {unit.assigned_location}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                      {unit.crew_size}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(["Standby", "Assigned (Approved)", "Maintenance"] as RescueUnitStatus[]).map(
                          (st) => {
                            const active = unit.status === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={busyId === unit.id}
                                onClick={() => changeUnitStatus(unit, st)}
                                className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold transition-colors whitespace-nowrap ${
                                  active
                                    ? st === "Assigned (Approved)"
                                      ? "bg-emerald-600 text-white"
                                      : st === "Maintenance"
                                        ? "bg-amber-600 text-white"
                                        : "bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                                }`}
                              >
                                {st}
                              </button>
                            );
                          }
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
