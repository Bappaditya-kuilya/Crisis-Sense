import React, { Suspense, lazy } from "react";
import { Radio, X } from "lucide-react";
import type { IncidentCluster, SimulateNightMessage, Urgency } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";
import type { SitRepSummary } from "../utils/sitrep";
import type { NotificationFeedItem } from "./NotificationCenterDrawer";
import type { LiveAlertToast } from "../hooks/useRealtimeStream";
import type { NavSection } from "./Sidebar";
import type { QueueFilterKey } from "./IncidentQueue";
import type { TriageSourceChannel } from "./ActiveWorkspace";

const IntakeModal = lazy(() =>
  import("./IntakeModal").then((m) => ({ default: m.IntakeModal }))
);
const SitRepModal = lazy(() =>
  import("./SitRepModal").then((m) => ({ default: m.SitRepModal }))
);
const IncidentDetailDrawer = lazy(() =>
  import("./IncidentDetailDrawer").then((m) => ({ default: m.IncidentDetailDrawer }))
);
const NotificationCenterDrawer = lazy(() =>
  import("./NotificationCenterDrawer").then((m) => ({
    default: m.NotificationCenterDrawer,
  }))
);

export interface AppOverlaysProps {
  liveToast: LiveAlertToast | null;
  onDismissToast: () => void;
  notificationsOpen: boolean;
  onCloseNotifications: () => void;
  notifications: NotificationFeedItem[];
  soundEnabled: boolean;
  onToggleSound: () => void;
  onMarkAllRead: () => void;
  onMarkItemRead: (id: string) => void;
  pendingVerifyCount: number;
  sseConnected: boolean;
  intakeModalOpen: boolean;
  intakeModalTab: "single" | "bulk" | "simulate";
  autoVoice: boolean;
  onCloseIntakeModal: () => void;
  onSubmitMessages: (params: {
    messages: string[];
    source_channel: TriageSourceChannel;
    image_data_url?: string;
    image_label?: string;
  }) => Promise<unknown>;
  simMessages: SimulateNightMessage[];
  simRunning: boolean;
  simIndex: number;
  simSpeed: 1 | 2;
  onSimTogglePlay: () => void;
  onSimStep: () => Promise<void>;
  onSimReset: () => void;
  onSimSpeedChange: (speed: 1 | 2) => void;
  sitRepOpen: boolean;
  sitRepData: SitRepSummary | null;
  sitRepLoading: boolean;
  onCloseSitRep: () => void;
  onDownloadSitRep: (sitrep: SitRepSummary) => void;
  selectedCluster: IncidentCluster | null;
  onSelectClusterId: (id: string | null) => void;
  onNavigate: (section: NavSection) => void;
  onQueueFilterChange: (filter: QueueFilterKey) => void;
  onVerifyIncident: (params: {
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

export function AppOverlays(props: AppOverlaysProps) {
  return (
    <>
      {props.liveToast && (
        <div
          data-testid="live-alert-toast"
          role="status"
          className={`fixed bottom-14 right-5 z-40 max-w-sm rounded-2xl border px-4 py-3 shadow-xl backdrop-blur-md flex items-start gap-3 ${
            props.liveToast.severity === "critical"
              ? "bg-[#181115]/95 border-rose-500/50 text-white"
              : "bg-[#121720]/95 border-slate-700 text-white"
          }`}
        >
          <Radio className="w-4 h-4 text-[#E54D3D] mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-bold leading-snug">{props.liveToast.title}</div>
            <p className="mt-0.5 text-[11.5px] text-slate-300 line-clamp-2">
              {props.liveToast.detail}
            </p>
            {props.liveToast.targetId && (
              <button
                type="button"
                onClick={() => {
                  props.onSelectClusterId(props.liveToast!.targetId!);
                  props.onDismissToast();
                }}
                className="mt-1.5 text-[11.5px] font-semibold text-rose-300 hover:text-white underline underline-offset-2"
              >
                Inspect Incident →
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={props.onDismissToast}
            aria-label="Dismiss live alert"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {props.notificationsOpen && (
        <Suspense fallback={null}>
          <NotificationCenterDrawer
            open={props.notificationsOpen}
            onClose={props.onCloseNotifications}
            items={props.notifications}
            soundEnabled={props.soundEnabled}
            onToggleSound={props.onToggleSound}
            onMarkAllRead={props.onMarkAllRead}
            onJumpToItem={(item) => {
              props.onMarkItemRead(item.id);
              if (item.targetId) props.onSelectClusterId(item.targetId);
              else if (item.type === "advisory:published" || item.type === "advisory:updated")
                props.onNavigate("advisories");
              else if (item.type === "resource:updated" || item.type === "unit:updated")
                props.onNavigate("resources");
            }}
            pendingVerifyCount={props.pendingVerifyCount}
            onJumpToVerificationQueue={() => {
              props.onNavigate("queue");
              props.onQueueFilterChange("NeedsVerification");
            }}
            sseConnected={props.sseConnected}
            t={props.t}
          />
        </Suspense>
      )}

      {props.intakeModalOpen && (
        <Suspense fallback={null}>
          <IntakeModal
            open={props.intakeModalOpen}
            initialTab={props.intakeModalTab}
            autoStartVoice={props.autoVoice}
            onClose={props.onCloseIntakeModal}
            onSubmitMessages={async (p) => {
              await props.onSubmitMessages(p);
            }}
            simMessages={props.simMessages}
            simRunning={props.simRunning}
            simIndex={props.simIndex}
            simSpeed={props.simSpeed}
            onSimTogglePlay={props.onSimTogglePlay}
            onSimStep={props.onSimStep}
            onSimReset={props.onSimReset}
            onSimSpeedChange={props.onSimSpeedChange}
            t={props.t}
          />
        </Suspense>
      )}

      {props.sitRepOpen && (
        <Suspense fallback={null}>
          <SitRepModal
            sitrep={props.sitRepData}
            loading={props.sitRepLoading}
            onClose={props.onCloseSitRep}
            onDownloadMarkdown={props.onDownloadSitRep}
          />
        </Suspense>
      )}

      {props.selectedCluster && (
        <Suspense fallback={null}>
          <IncidentDetailDrawer
            cluster={props.selectedCluster}
            onClose={() => props.onSelectClusterId(null)}
            onVerify={props.onVerifyIncident}
            onApprovePlan={props.onApprovePlan}
            t={props.t}
          />
        </Suspense>
      )}
    </>
  );
}
