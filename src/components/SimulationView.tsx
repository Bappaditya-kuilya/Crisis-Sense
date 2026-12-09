import React from "react";
import type { IncidentCluster, QueueStats, SimulateNightMessage } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";
import { IntakeWorkbench } from "./IntakeWorkbench";
import { IncidentQueue, type QueueFilterKey } from "./IncidentQueue";

interface SimulationViewProps {
  clusters: IncidentCluster[];
  stats: QueueStats;
  queueFilter: QueueFilterKey;
  onQueueFilterChange: (next: QueueFilterKey) => void;
  searchQuery: string;
  onSearchChange: (next: string) => void;
  onSelectCluster: (cluster: IncidentCluster) => void;
  onOpenNewReport: () => void;
  onSubmitMessages: (params: {
    messages: string[];
    source_channel:
      | "Web Console"
      | "Bulk Paste"
      | "Voice Dictation"
      | "Field Photo"
      | "Simulate Night"
      | "WhatsApp"
      | "SMS"
      | "Voice Transcript"
      | "Social Feed";
    image_data_url?: string;
    image_label?: string;
  }) => Promise<void>;
  simMessages: SimulateNightMessage[];
  simRunning: boolean;
  simIndex: number;
  simSpeed: 1 | 2;
  onSimTogglePlay: () => void;
  onSimStep: () => void;
  onSimReset: () => void;
  onSimSpeedChange: (speed: 1 | 2) => void;
  t: UiDictionary;
}

export function SimulationView({
  clusters,
  stats,
  queueFilter,
  onQueueFilterChange,
  searchQuery,
  onSearchChange,
  onSelectCluster,
  onOpenNewReport,
  onSubmitMessages,
  simMessages,
  simRunning,
  simIndex,
  simSpeed,
  onSimTogglePlay,
  onSimStep,
  onSimReset,
  onSimSpeedChange,
  t,
}: SimulationViewProps) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
          Simulate Night — Cyclone Landfall Live Replay
        </h1>
        <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
          Stream realistic mixed-language (Banglish, Hindi, English) distress reports, duplicates,
          missing-location panic messages, pranks, and prompt-injection tests in real time.
        </p>
      </div>

      <IntakeWorkbench
        onSubmitMessages={onSubmitMessages}
        simMessages={simMessages}
        simRunning={simRunning}
        simIndex={simIndex}
        simSpeed={simSpeed}
        onSimTogglePlay={onSimTogglePlay}
        onSimStep={onSimStep}
        onSimReset={onSimReset}
        onSimSpeedChange={onSimSpeedChange}
        initialTab="simulate"
        t={t}
      />

      <IncidentQueue
        clusters={clusters}
        stats={stats}
        filter={queueFilter}
        onFilterChange={onQueueFilterChange}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        onSelectCluster={onSelectCluster}
        onOpenNewReport={onOpenNewReport}
        t={t}
      />
    </div>
  );
}
