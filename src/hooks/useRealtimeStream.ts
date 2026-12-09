import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeEventPayload } from "../types/incident";
import type { NotificationFeedItem } from "../components/NotificationCenterDrawer";

export interface LiveAlertToast {
  id: string;
  title: string;
  detail: string;
  severity: "critical" | "warning" | "info";
  targetId?: string;
}

function playCriticalAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [880, 1174.66];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.14);
    });
  } catch {
    // Ignore autoplay restriction before user interaction
  }
}

function toNotificationItem(
  payload: RealtimeEventPayload,
  read = false
): NotificationFeedItem {
  return {
    id: payload.id,
    type: payload.type,
    title: payload.title,
    detail: payload.detail,
    severity:
      payload.severity === "critical"
        ? "critical"
        : payload.severity === "high"
          ? "warning"
          : "info",
    timestamp: payload.created_at,
    read,
    targetId: payload.incident_id,
  };
}

interface UseRealtimeStreamCallbacks {
  onIncidentsChanged: () => void;
  onIntakeRateChanged: () => void;
  onAdvisoriesChanged: () => void;
  onResourcesChanged: () => void;
  onUnitsChanged: () => void;
}

export function useRealtimeStream(callbacks: UseRealtimeStreamCallbacks) {
  const [notifications, setNotifications] = useState<NotificationFeedItem[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [liveToast, setLiveToast] = useState<LiveAlertToast | null>(null);

  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource("/api/events/stream");

    source.onopen = () => setSseConnected(true);
    source.onerror = () => setSseConnected(false);

    source.addEventListener("init", (evt) => {
      try {
        const initData = JSON.parse((evt as MessageEvent).data) as {
          events?: RealtimeEventPayload[];
        };
        setSseConnected(true);
        if (Array.isArray(initData.events) && initData.events.length > 0) {
          const seeded: NotificationFeedItem[] = [];
          for (const ev of initData.events) {
            if (!ev?.id || seenEventIdsRef.current.has(ev.id)) continue;
            seenEventIdsRef.current.add(ev.id);
            seeded.push(toNotificationItem(ev, true));
          }
          if (seeded.length > 0) {
            setNotifications((prev) => [...seeded.reverse(), ...prev].slice(0, 40));
          }
        }
      } catch {
        // Ignore malformed init payload
      }
    });

    source.addEventListener("alert", (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as RealtimeEventPayload;
        if (!payload?.id || seenEventIdsRef.current.has(payload.id)) return;
        seenEventIdsRef.current.add(payload.id);
        if (seenEventIdsRef.current.size > 200) {
          const oldest = seenEventIdsRef.current.values().next().value;
          if (oldest) seenEventIdsRef.current.delete(oldest);
        }

        const item = toNotificationItem(payload, false);

        if (payload.type === "incident:triaged") {
          callbacksRef.current.onIncidentsChanged();
          callbacksRef.current.onIntakeRateChanged();
          if (payload.severity === "critical" && soundEnabledRef.current) {
            playCriticalAlertChime();
          }
        } else if (payload.type === "advisory:published") {
          callbacksRef.current.onAdvisoriesChanged();
          if (payload.severity === "critical" && soundEnabledRef.current) {
            playCriticalAlertChime();
          }
        } else if (payload.type === "advisory:updated") {
          callbacksRef.current.onAdvisoriesChanged();
        } else if (payload.type === "resource:updated") {
          callbacksRef.current.onResourcesChanged();
        } else if (payload.type === "unit:updated") {
          callbacksRef.current.onUnitsChanged();
        } else if (
          payload.type === "incident:verified" ||
          payload.type === "plan:approved" ||
          payload.type === "queue:reset"
        ) {
          callbacksRef.current.onIncidentsChanged();
        }

        setNotifications((prev) => [item, ...prev].slice(0, 40));
        if (
          payload.type === "incident:triaged" ||
          payload.type === "advisory:published" ||
          payload.severity !== "info"
        ) {
          setLiveToast({
            id: item.id,
            title: item.title,
            detail: item.detail,
            severity: item.severity,
            targetId: item.targetId,
          });
        }
      } catch {
        // Ignore non-JSON keepalive packets
      }
    });

    return () => {
      source.close();
      setSseConnected(false);
    };
  }, []);

  useEffect(() => {
    if (!liveToast) return;
    const timer = setTimeout(() => setLiveToast(null), 6000);
    return () => clearTimeout(timer);
  }, [liveToast]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const markItemRead = useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, read: true } : item))
    );
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => !prev);
  }, []);

  const dismissToast = useCallback(() => setLiveToast(null), []);

  return {
    notifications,
    unreadCount,
    soundEnabled,
    sseConnected,
    liveToast,
    toggleSound,
    markAllRead,
    markItemRead,
    dismissToast,
  };
}
