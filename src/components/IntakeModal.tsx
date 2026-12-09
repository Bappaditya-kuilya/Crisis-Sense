import React, { useRef } from "react";
import { X } from "lucide-react";
import type { SimulateNightMessage } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";
import { useModalFocusTrap } from "../hooks/useModalFocusTrap";
import { IntakeWorkbench } from "./IntakeWorkbench";

interface IntakeModalProps {
  open: boolean;
  initialTab: "single" | "bulk" | "simulate";
  autoStartVoice: boolean;
  onClose: () => void;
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

export function IntakeModal({
  open,
  initialTab,
  autoStartVoice,
  onClose,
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
}: IntakeModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap({
    open,
    onClose,
    containerRef: dialogRef,
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Submit Citizen Emergency Report"
      data-testid="intake-modal"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between mb-2 px-1">
          <span className="font-display text-white font-bold text-[15px]">
            CrisisSense Triage Intake
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close intake modal"
            className="p-1.5 rounded-lg bg-white/15 text-white hover:bg-white/25"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <IntakeWorkbench
          onSubmitMessages={async (params) => {
            await onSubmitMessages(params);
            onClose();
          }}
          simMessages={simMessages}
          simRunning={simRunning}
          simIndex={simIndex}
          simSpeed={simSpeed}
          onSimTogglePlay={onSimTogglePlay}
          onSimStep={onSimStep}
          onSimReset={onSimReset}
          onSimSpeedChange={onSimSpeedChange}
          initialTab={initialTab}
          autoStartVoice={autoStartVoice}
          t={t}
        />
      </div>
    </div>
  );
}
