import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Code2,
  Loader2,
  MessageSquare,
  Send,
  SignalHigh,
  SignalZero,
  Smartphone,
  Trash2,
  UploadCloud,
} from "lucide-react";
import type { IncidentCluster, SimulatedTwilioSmsResponse } from "../types/incident";
import { submitSimulatedTwilioSms } from "../lib/api";
import { OFFLINE_SMS_PRESETS, parseOfflineSmsPayload } from "../utils/smsGateway";

const OFFLINE_OUTBOX_KEY = "crisissense.offline_sms_outbox.v1";

interface QueuedOfflineSms {
  id: string;
  sender: string;
  body: string;
  queued_at: string;
}

interface SmsGatewaySimulatorProps {
  onSmsDelivered?: (cluster: IncidentCluster) => void;
}

function loadOfflineOutbox(): QueuedOfflineSms[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is QueuedOfflineSms =>
          item &&
          typeof item.id === "string" &&
          typeof item.sender === "string" &&
          typeof item.body === "string" &&
          typeof item.queued_at === "string",
      )
      .slice(0, 15);
  } catch {
    return [];
  }
}

export function SmsGatewaySimulator({ onSmsDelivered }: SmsGatewaySimulatorProps) {
  const [senderPhone, setSenderPhone] = useState(OFFLINE_SMS_PRESETS[0].sender);
  const [smsBody, setSmsBody] = useState(OFFLINE_SMS_PRESETS[0].body);
  const [offlineMode, setOfflineMode] = useState(false);
  const [outbox, setOutbox] = useState<QueuedOfflineSms[]>(() => loadOfflineOutbox());
  const [delivering, setDelivering] = useState(false);
  const [flushing, setFlushing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<SimulatedTwilioSmsResponse[]>([]);
  const [expandedTwimlSid, setExpandedTwimlSid] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(OFFLINE_OUTBOX_KEY, JSON.stringify(outbox));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }, [outbox]);

  // Live zero-latency client-side parser preview as the user types or loads a preset
  const livePreview = useMemo(
    () => parseOfflineSmsPayload({ body: smsBody, from: senderPhone }),
    [smsBody, senderPhone],
  );

  const handleQueueOrSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = smsBody.trim();
    if (trimmed.length < 3) {
      setErrorMsg("Enter an SMS distress alert (at least 3 characters) or pick a preset below.");
      return;
    }

    if (offlineMode) {
      const queued: QueuedOfflineSms = {
        id: `smsq-${Date.now().toString(36)}`,
        sender: senderPhone.trim() || "+919830100000",
        body: trimmed,
        queued_at: new Date().toISOString(),
      };
      setOutbox((prev) => [queued, ...prev].slice(0, 15));
      setSmsBody("");
      return;
    }

    setDelivering(true);
    try {
      const response = await submitSimulatedTwilioSms({
        From: senderPhone.trim() || "+919830100000",
        Body: trimmed,
      });
      setReceipts((prev) => [response, ...prev].slice(0, 6));
      setExpandedTwimlSid(response.gateway_meta.message_sid);
      onSmsDelivered?.(response.cluster);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to deliver simulated SMS.");
    } finally {
      setDelivering(false);
    }
  };

  const handleFlushOutbox = async () => {
    if (outbox.length === 0 || flushing) return;
    setErrorMsg(null);
    setOfflineMode(false);
    setFlushing(true);

    const remaining: QueuedOfflineSms[] = [];
    const delivered: SimulatedTwilioSmsResponse[] = [];

    for (const item of [...outbox].reverse()) {
      try {
        const res = await submitSimulatedTwilioSms({
          From: item.sender,
          Body: item.body,
          offline_queued_at: item.queued_at,
        });
        delivered.unshift(res);
        onSmsDelivered?.(res.cluster);
      } catch {
        remaining.push(item);
      }
    }

    setOutbox(remaining);
    if (delivered.length > 0) {
      setReceipts((prev) => [...delivered, ...prev].slice(0, 6));
      setExpandedTwimlSid(delivered[0].gateway_meta.message_sid);
    }
    if (remaining.length > 0) {
      setErrorMsg(`${remaining.length} queued SMS could not be delivered. Please retry.`);
    }
    setFlushing(false);
  };

  return (
    <div data-testid="sms-gateway-simulator" className="space-y-4">
      {/* Gateway Status & Offline Cell-Tower Toggle */}
      <div className="rounded-xl bg-slate-900 text-slate-100 border border-slate-800 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="font-display text-[12.5px] font-bold truncate">
              Simulated Twilio SMS ·{" "}
              <span className="font-mono text-emerald-300">+91-1800-SOS-SIM</span>
            </span>
          </div>
          <button
            type="button"
            data-testid="toggle-offline-sms-mode"
            aria-pressed={offlineMode}
            onClick={() => setOfflineMode((v) => !v)}
            className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-semibold border transition-colors cursor-pointer ${
              offlineMode
                ? "bg-amber-500 text-slate-950 border-amber-300"
                : "bg-emerald-950/80 text-emerald-300 border-emerald-500/40 hover:bg-emerald-900/70"
            }`}
          >
            {offlineMode ? (
              <SignalZero className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <SignalHigh className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{offlineMode ? "Offline Outbox Mode" : "Cell Signal Online"}</span>
          </button>
        </div>
        <p className="text-[11.5px] text-slate-300 leading-relaxed">
          Simulates Twilio Programmable Messaging (
          <code className="font-mono text-sky-300">POST /api/webhooks/twilio-sms</code>) for
          zero-data areas. Supports natural EN/HI/BN SMS or compact keypad syntax (
          <code className="font-mono text-amber-300">SOS HALDIA P:6 INJ:Y NEED:BOAT</code>). Sender
          numbers are automatically masked before storage.
        </p>
      </div>

      {/* Offline SMS Presets */}
      <div className="space-y-1.5">
        <div className="text-[12px] font-semibold text-slate-600 dark:text-slate-400">
          Realistic Offline Coastal SMS Presets
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {OFFLINE_SMS_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`sms-preset-${preset.id}`}
              onClick={() => {
                setSenderPhone(preset.sender);
                setSmsBody(preset.body);
                setErrorMsg(null);
              }}
              className="text-left rounded-xl bg-slate-50 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 px-3 py-2 transition-colors cursor-pointer"
            >
              <div className="text-[12px] font-bold text-slate-900 dark:text-slate-100">
                {preset.label}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {preset.note}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* SMS Composer Form */}
      <form onSubmit={handleQueueOrSend} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="sms-sender-phone"
              className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Citizen Mobile (Auto-Masked)
            </label>
            <input
              id="sms-sender-phone"
              type="tel"
              value={senderPhone}
              onChange={(e) => setSenderPhone(e.target.value)}
              placeholder="+919000012345"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 px-3 py-2 flex flex-col justify-center">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Stored Privacy Alias
            </span>
            <span className="font-mono text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
              {livePreview.masked_sender}
            </span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor="sms-raw-body"
              className="text-[12px] font-bold text-slate-800 dark:text-slate-200"
            >
              Raw Offline SMS Text
            </label>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {livePreview.char_count} chars · {livePreview.sms_segments} {livePreview.encoding} seg
            </span>
          </div>
          <textarea
            id="sms-raw-body"
            rows={3}
            value={smsBody}
            onChange={(e) => setSmsBody(e.target.value)}
            placeholder="Example: SOS HALDIA P:6 INJ:Y NEED:BOAT Water entering house..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-[13px] font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        {/* Live Automatic SMS Parser Breakdown Preview */}
        {smsBody.trim().length > 0 && (
          <div
            data-testid="sms-live-parser-preview"
            className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200/80 dark:border-indigo-500/30 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-[11.5px] font-bold text-indigo-900 dark:text-indigo-200">
              <span className="flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Automatic SMS Parser Preview</span>
              </span>
              <span className="font-mono text-[10.5px] text-indigo-700 dark:text-indigo-300">
                {livePreview.is_structured_code ? "Structured Keypad SMS" : "Natural Text SMS"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11.5px]">
              <div className="rounded-lg bg-white/85 dark:bg-slate-900/80 px-2.5 py-1.5 border border-indigo-200/60 dark:border-indigo-500/20">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Location Hint</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {livePreview.parsed_location ?? "None (Withhold Map)"}
                </div>
              </div>
              <div className="rounded-lg bg-white/85 dark:bg-slate-900/80 px-2.5 py-1.5 border border-indigo-200/60 dark:border-indigo-500/20">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">People</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {livePreview.parsed_people_count ?? "Unknown"}
                </div>
              </div>
              <div className="rounded-lg bg-white/85 dark:bg-slate-900/80 px-2.5 py-1.5 border border-indigo-200/60 dark:border-indigo-500/20">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Injury / Med</div>
                <div
                  className={`font-bold ${
                    livePreview.parsed_injury
                      ? "text-rose-700 dark:text-rose-300"
                      : "text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {livePreview.parsed_injury ? "Flagged Urgent" : "None Detected"}
                </div>
              </div>
              <div className="rounded-lg bg-white/85 dark:bg-slate-900/80 px-2.5 py-1.5 border border-indigo-200/60 dark:border-indigo-500/20">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Needs</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {livePreview.parsed_needs.length > 0
                    ? livePreview.parsed_needs.join(", ")
                    : "Auto-triage"}
                </div>
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/30 px-3 py-2 text-[12px] font-medium text-rose-800 dark:text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={delivering}
          data-testid="submit-simulated-sms-btn"
          className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-display text-[14px] font-bold transition-colors disabled:opacity-50 cursor-pointer ${
            offlineMode
              ? "bg-amber-500 hover:bg-amber-400 text-slate-950"
              : "bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white"
          }`}
        >
          {delivering ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : offlineMode ? (
            <Clock className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Send className="w-4 h-4" aria-hidden="true" />
          )}
          <span>
            {delivering
              ? "Parsing & Delivering via Simulated Twilio..."
              : offlineMode
                ? "Queue SMS in Offline Outbox"
                : "Send SMS to Simulated Twilio Gateway"}
          </span>
        </button>
      </form>

      {/* Queued Offline Outbox (LocalStorage-backed cell-tower retry queue) */}
      {outbox.length > 0 && (
        <div
          data-testid="offline-sms-outbox"
          className="rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-500/35 p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-amber-950 dark:text-amber-200">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>Offline Handset SMS Outbox ({outbox.length} waiting for signal)</span>
            </div>
            <button
              type="button"
              disabled={flushing}
              data-testid="flush-offline-outbox-btn"
              onClick={() => void handleFlushOutbox()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white px-3 py-1.5 text-[11.5px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {flushing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{flushing ? "Delivering..." : "Restore Signal & Deliver All"}</span>
            </button>
          </div>
          <div className="space-y-1.5">
            {outbox.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-amber-200/70 dark:border-amber-500/20 px-3 py-2 text-[12px]"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Queued {new Date(item.queued_at).toLocaleTimeString("en-GB", { hour12: false })}
                  </div>
                  <div className="font-mono text-[12px] text-slate-900 dark:text-slate-100 break-words">
                    {item.body}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Remove queued SMS"
                  onClick={() => setOutbox((prev) => prev.filter((q) => q.id !== item.id))}
                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Delivered Simulated Twilio Receipts & TwiML Auto-Replies */}
      {receipts.length > 0 && (
        <div data-testid="sms-delivery-receipts" className="space-y-2.5 pt-1">
          <div className="text-[12px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <CheckCircle2
              className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <span>Parsed SMS Receipts &amp; Twilio Auto-Replies ({receipts.length})</span>
          </div>
          {receipts.map((rec) => {
            const sid = rec.gateway_meta.message_sid;
            const showXml = expandedTwimlSid === sid;
            return (
              <div
                key={sid}
                data-testid="sms-receipt-card"
                className="rounded-xl bg-emerald-50/75 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-500/30 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <span className="font-bold text-emerald-900 dark:text-emerald-200">
                    {rec.cluster.urgency} Priority · Score {rec.cluster.priority_score} · Ref #
                    {rec.cluster.id.slice(0, 8)}
                  </span>
                  <span className="font-mono text-[10.5px] text-emerald-700 dark:text-emerald-400">
                    {sid.slice(0, 14)}… · {rec.gateway_meta.latency_ms}ms
                  </span>
                </div>
                <div className="text-[12px] text-slate-800 dark:text-slate-200">
                  <strong>Location:</strong>{" "}
                  {rec.cluster.location ?? "Unlocated — withheld from map for operator callback"} ·{" "}
                  <strong>Sender:</strong>{" "}
                  <span className="font-mono">{rec.parsed_sms.masked_sender}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">
                    {rec.gateway_meta.carrier_note}
                  </span>
                  <button
                    type="button"
                    onClick={() => setExpandedTwimlSid(showXml ? null : sid)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer shrink-0"
                  >
                    <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{showXml ? "Hide TwiML" : "Inspect TwiML XML"}</span>
                  </button>
                </div>
                {showXml && (
                  <pre
                    data-testid="sms-twiml-xml"
                    className="rounded-lg bg-slate-950 text-emerald-300 p-2.5 text-[11px] font-mono whitespace-pre-wrap break-words leading-relaxed"
                  >
                    {rec.twiml_reply}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
