import { Pause, Play, Radio, RotateCcw, SkipForward } from "lucide-react";
import type { SimulateNightMessage } from "../types/incident";

interface SimulateNightPanelProps {
  simMessages: SimulateNightMessage[];
  simRunning: boolean;
  simIndex: number;
  simSpeed: 1 | 2;
  onSimTogglePlay: () => void;
  onSimStep: () => void;
  onSimReset: () => void;
  onSimSpeedChange: (speed: 1 | 2) => void;
}

/** "Simulate Night" replay tab: transport controls plus the incoming stream preview. */
export function SimulateNightPanel({
  simMessages,
  simRunning,
  simIndex,
  simSpeed,
  onSimTogglePlay,
  onSimStep,
  onSimReset,
  onSimSpeedChange,
}: SimulateNightPanelProps) {
  const currentSimClock =
    simIndex > 0 && simMessages[simIndex - 1]
      ? `${simMessages[simIndex - 1].sim_time} IST`
      : "22:15 IST";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#121720] text-white px-4 py-3.5 border border-white/10">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-slate-300">
            <Radio className="w-3.5 h-3.5 text-[#E54D3D]" aria-hidden="true" />
            <span>Cyclone Landfall Live Replay · Purba Medinipur</span>
          </div>
          <div className="mt-1 font-mono text-[15px] font-semibold tabular-nums">
            {currentSimClock}{" "}
            <span className="text-slate-400 text-[12.5px] font-normal">
              ({simIndex} / {simMessages.length} streamed)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSimTogglePlay}
            disabled={simIndex >= simMessages.length && !simRunning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E54D3D] text-white text-[12.5px] font-semibold hover:bg-[#CF3C2D] disabled:opacity-50"
          >
            {simRunning ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{simIndex > 0 ? "Resume" : "Play Night"}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onSimStep}
            disabled={simIndex >= simMessages.length}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/10 text-white text-[12.5px] font-medium hover:bg-white/15 disabled:opacity-40"
          >
            <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Step</span>
          </button>
          <button
            type="button"
            onClick={() => onSimSpeedChange(simSpeed === 1 ? 2 : 1)}
            className="px-2.5 py-2 rounded-xl bg-white/10 text-white font-mono text-[12px] font-semibold hover:bg-white/15"
          >
            {simSpeed}x
          </button>
          <button
            type="button"
            onClick={onSimReset}
            aria-label="Reset Simulate Night replay"
            className="p-2 rounded-xl bg-white/10 text-slate-200 hover:bg-white/15"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Incoming Stream Preview */}
      <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
        {simMessages.map((m, idx) => {
          const processed = idx < simIndex;
          const isNext = idx === simIndex;
          return (
            <div
              key={m.id}
              className={`px-3.5 py-2.5 text-[12.5px] flex items-start justify-between gap-3 ${
                isNext
                  ? "bg-amber-50/70 dark:bg-amber-950/30"
                  : processed
                    ? "bg-white dark:bg-[#111827]"
                    : "bg-slate-50/60 dark:bg-slate-900/50 opacity-75"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                    {m.sim_time}
                  </span>
                  <span>·</span>
                  <span>{m.channel}</span>
                  <span>·</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {m.scenario_tag}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-800 dark:text-slate-200 truncate">
                  {m.text
                    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL_REDACTED]")
                    .replace(/(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g, "[ID_REDACTED]")
                    .replace(
                      /(?<!\d)(?:(?:\+91|91|0)[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g,
                      "[PHONE_REDACTED]",
                    )}
                </p>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  processed
                    ? "text-emerald-700 dark:text-emerald-400"
                    : isNext
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {processed ? "Triaged" : isNext ? "Next" : "Queued"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
