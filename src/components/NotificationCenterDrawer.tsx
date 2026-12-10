import { useRef } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Megaphone,
  Radio,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { RealtimeEventPayload } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";
import { useModalFocusTrap } from "../hooks/useModalFocusTrap";

export interface NotificationFeedItem {
  id: string;
  type: RealtimeEventPayload["type"];
  title: string;
  detail: string;
  severity: "critical" | "warning" | "info";
  timestamp: string;
  read: boolean;
  targetId?: string;
}

interface NotificationCenterDrawerProps {
  open: boolean;
  onClose: () => void;
  items: NotificationFeedItem[];
  soundEnabled: boolean;
  onToggleSound: () => void;
  onMarkAllRead: () => void;
  onJumpToItem: (item: NotificationFeedItem) => void;
  pendingVerifyCount: number;
  onJumpToVerificationQueue: () => void;
  sseConnected: boolean;
  t: UiDictionary;
}

export function NotificationCenterDrawer({
  open,
  onClose,
  items,
  soundEnabled,
  onToggleSound,
  onMarkAllRead,
  onJumpToItem,
  pendingVerifyCount,
  onJumpToVerificationQueue,
  sseConnected,
  t,
}: NotificationCenterDrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap({
    open,
    onClose,
    containerRef: panelRef,
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={t.notificationsTitle}
      data-testid="notification-center-drawer"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-md bg-white dark:bg-[#111827] h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col focus:outline-none"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-4 h-4 text-[#E54D3D] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100 leading-tight">
                {t.notificationsTitle}
              </h2>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                <Radio
                  className={`w-3 h-3 ${sseConnected ? "text-emerald-500" : "text-amber-500"}`}
                  aria-hidden="true"
                />
                <span>
                  {sseConnected ? "Real-Time Stream Connected" : "Reconnecting Stream..."}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? "Mute P0 alert sound" : "Enable P0 alert sound"}
              title={soundEnabled ? "P0 Alert Sound On" : "P0 Alert Sound Muted"}
              className={`p-2 rounded-xl border text-[12px] transition-colors ${
                soundEnabled
                  ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400"
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pending Verification Shortcut */}
        {pendingVerifyCount > 0 && (
          <button
            type="button"
            onClick={() => {
              onJumpToVerificationQueue();
              onClose();
            }}
            className="mx-4 mt-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-amber-100/70 dark:hover:bg-amber-950/60 transition-colors"
          >
            <div className="flex items-center gap-2 text-[12.5px] font-semibold text-amber-900 dark:text-amber-200">
              <ShieldAlert
                className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <span>{pendingVerifyCount} report(s) awaiting human verification</span>
            </div>
            <span className="text-[11.5px] font-bold text-amber-800 dark:text-amber-300 shrink-0">
              Review →
            </span>
          </button>
        )}

        {/* Toolbar */}
        <div className="px-5 pt-3 pb-2 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
          <span className="font-mono tabular-nums">{items.length} recent events</span>
          {items.some((i) => !i.read) && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
            >
              <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {/* Event Stream List */}
        <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-2">
          {items.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-slate-500 dark:text-slate-400">
              No live alerts yet. New distress reports, Citizen SOS alerts, and advisories will
              stream here instantly.
            </div>
          ) : (
            items.map((item) => {
              const Icon =
                item.type === "advisory:published" || item.type === "advisory:updated"
                  ? Megaphone
                  : item.severity === "critical"
                    ? AlertTriangle
                    : Bell;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onJumpToItem(item);
                    onClose();
                  }}
                  className={`w-full text-left rounded-xl border p-3 transition-colors ${
                    item.severity === "critical"
                      ? "bg-rose-50/75 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-950/45"
                      : !item.read
                        ? "bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        : "bg-white dark:bg-[#111827] border-slate-200/60 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900 dark:text-slate-100">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          item.severity === "critical"
                            ? "text-[#E54D3D]"
                            : item.severity === "warning"
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-sky-600 dark:text-sky-400"
                        }`}
                        aria-hidden="true"
                      />
                      <span>{item.title}</span>
                    </div>
                    <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] text-slate-600 dark:text-slate-300 line-clamp-2">
                    {item.detail}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
