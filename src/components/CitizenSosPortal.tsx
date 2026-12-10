import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  Info,
  Loader2,
  MapPin,
  Megaphone,
  Mic,
  MicOff,
  Navigation,
  PhoneCall,
  Send,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Waves,
} from "lucide-react";
import type {
  CoastalWeatherSnapshot,
  IncidentCluster,
  LiveReliefResource,
  MapsGroundingResponse,
  PublicAdvisory,
} from "../types/incident";
import type { UiDictionary, UiLanguage } from "../i18n/translations";
import {
  COASTAL_LANDMARKS,
  computeNearestReliefRoutes,
  computeOccupancyPct,
  findNearestCoastalLandmark,
  haversineDistanceKm,
} from "../utils/reliefResources";
import { queryGoogleMapsGrounding } from "../lib/api";
import { sanitizeExternalMapsUrl } from "../utils/safeUrl";
import { CoastalWeatherWidget } from "./CoastalWeatherWidget";
import { SmsGatewaySimulator } from "./SmsGatewaySimulator";

interface CitizenSosPortalProps {
  uiLang: UiLanguage;
  onUiLangChange: (lang: UiLanguage) => void;
  advisories: PublicAdvisory[];
  resources: LiveReliefResource[];
  weather: CoastalWeatherSnapshot | null;
  onSubmitSos: (params: {
    message: string;
    image_data_url?: string;
    image_label?: string;
  }) => Promise<IncidentCluster | null>;
  onSmsDelivered?: (cluster: IncidentCluster) => void;
  onReturnToControlRoom: () => void;
  t: UiDictionary;
}

const HAZARD_PRESETS = [
  {
    id: "flood-trapped",
    label: "Trapped in Floodwater",
    template:
      "Water has entered ground floor, family trapped inside and need rescue boat urgently.",
  },
  {
    id: "medical-injury",
    label: "Injury / Medical Help",
    template: "Person injured and needs immediate ambulance and first-aid support.",
  },
  {
    id: "roof-stranded",
    label: "Stranded on Rooftop",
    template: "Water level rising fast, stranded on rooftop with children and elderly.",
  },
  {
    id: "power-water",
    label: "Drinking Water / Medicine",
    template: "Need clean drinking water, baby food, and essential medicine due to flooding.",
  },
];

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function CitizenSosPortal({
  uiLang,
  onUiLangChange,
  advisories,
  resources,
  weather,
  onSubmitSos,
  onSmsDelivered,
  onReturnToControlRoom,
  t,
}: CitizenSosPortalProps) {
  const [intakeChannel, setIntakeChannel] = useState<"web" | "sms">("web");
  const [selectedLandmark, setSelectedLandmark] = useState(COASTAL_LANDMARKS[0].name);
  const [customLocation, setCustomLocation] = useState("");
  const [gpsCoords, setGpsCoords] = useState<{
    lat: number;
    lng: number;
    snappedNote: string;
  } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [peopleCount, setPeopleCount] = useState("4");
  const [hasInjury, setHasInjury] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [listening, setListening] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<IncidentCluster | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsResult, setMapsResult] = useState<MapsGroundingResponse | null>(null);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const activeAdvisories = useMemo(() => advisories.filter((a) => a.active), [advisories]);

  // Reference coordinates for nearest-shelter finder (GPS if granted, else chosen coastal landmark)
  const referenceCoords = useMemo(() => {
    if (gpsCoords) return { lat: gpsCoords.lat, lng: gpsCoords.lng };
    const found =
      COASTAL_LANDMARKS.find((l) => l.name === selectedLandmark) ?? COASTAL_LANDMARKS[0];
    return { lat: found.lat, lng: found.lng };
  }, [gpsCoords, selectedLandmark]);

  const nearestLegs = useMemo(
    () => computeNearestReliefRoutes(referenceCoords.lat, referenceCoords.lng, resources),
    [referenceCoords, resources],
  );

  const rankedSheltersAndHospitals = useMemo(() => {
    return [...resources]
      .map((r) => ({
        resource: r,
        distanceKm: Number(
          haversineDistanceKm(referenceCoords.lat, referenceCoords.lng, r.lat, r.lng).toFixed(1),
        ),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 6);
  }, [referenceCoords, resources]);

  const handleRequestGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("Browser GPS unavailable. Select your nearest coastal landmark below.");
      return;
    }
    setGpsStatus("Locating via device GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const snapped = findNearestCoastalLandmark(latitude, longitude);
        setSelectedLandmark(snapped.landmark.name);
        setGpsCoords({
          lat: latitude,
          lng: longitude,
          snappedNote: `Nearest landmark: ${snapped.landmark.name} (${snapped.distanceKm} km)`,
        });
        setGpsStatus(`GPS locked · Nearest coastal hub: ${snapped.landmark.name}`);
      },
      () => {
        setGpsStatus(
          "GPS permission denied or unavailable. Please pick your block/landmark manually.",
        );
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setFormError("Voice dictation is unavailable in this browser. Type your message below.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = uiLang === "hi" ? "hi-IN" : uiLang === "bn" ? "bn-IN" : "en-IN";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setMessageText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = messageText.trim();
    if (!trimmed) {
      setFormError("Please describe your emergency situation or tap a quick emergency preset.");
      return;
    }

    const locPhrase = customLocation.trim() || selectedLandmark;
    const peoplePhrase =
      peopleCount.trim() && Number.parseInt(peopleCount, 10) > 0
        ? `${Number.parseInt(peopleCount, 10)} people affected.`
        : "";
    const injuryPhrase = hasInjury ? "Injured person needs urgent medical ambulance." : "";
    const composed = `SOS near ${locPhrase}: ${trimmed} ${peoplePhrase} ${injuryPhrase}`.trim();

    setSubmitting(true);
    try {
      const created = await onSubmitSos({ message: composed });
      setReceipt(created);
      setMessageText("");
      setHasInjury(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Unable to submit SOS report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="citizen-sos-portal"
      className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col"
    >
      <a
        href="#sos-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#121720] focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {receipt
          ? `SOS report received with reference ${receipt.id} and urgency ${receipt.urgency}.`
          : ""}
      </div>

      {/* Top Emergency Prototype Notice Banner */}
      <div className="bg-[#121720] text-white px-4 py-2.5 border-b border-white/10">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="font-medium text-slate-200">{t.disclaimer}</span>
          </div>
          <div className="flex items-center gap-3 font-mono font-bold text-rose-300">
            <span>Emergency: 112</span>
            <span aria-hidden="true">·</span>
            <span>WB Disaster: 1070</span>
          </div>
        </div>
      </div>

      {/* Portal Header */}
      <header className="bg-white dark:bg-[#111827] border-b border-slate-200/80 dark:border-slate-800 px-4 py-3.5 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#E54D3D] text-white flex items-center justify-center shrink-0">
              <Waves className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="font-display text-[17px] font-extrabold leading-tight">
                CrisisSense{" "}
                <span className="text-[#C62828] dark:text-rose-400">{t.citizenSosPortal}</span>
              </div>
              <div className="text-[11.5px] text-slate-500 dark:text-slate-400">
                Purba Medinipur &amp; Coastal West Bengal Public Assistance
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 text-[11.5px] font-semibold"
              role="group"
              aria-label="Portal language"
            >
              {(
                [
                  { id: "en", label: "EN" },
                  { id: "hi", label: "हिं" },
                  { id: "bn", label: "বাং" },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onUiLangChange(l.id)}
                  aria-pressed={uiLang === l.id}
                  className={`px-2 py-1 rounded-lg transition-colors ${
                    uiLang === l.id
                      ? "bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="return-control-room-btn"
              onClick={onReturnToControlRoom}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[12px] font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.controlRoomMode}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        id="sos-main-content"
        tabIndex={-1}
        className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 space-y-6 focus:outline-none"
      >
        {/* Official Emergency Helplines Strip */}
        <section
          aria-label="Official Emergency Helplines"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          {[
            { num: "112", label: "National Emergency Response", sub: "Police · Fire · Disaster" },
            {
              num: "1070",
              label: "WB State Disaster Control Room",
              sub: "24x7 Flood & Cyclone Desk",
            },
            { num: "108", label: "Emergency Medical Ambulance", sub: "Trauma & Hospital Transfer" },
          ].map((h) => (
            <a
              key={h.num}
              href={`tel:${h.num}`}
              className="flex items-center gap-3 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 px-4 py-3 hover:border-[#E54D3D]/50 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-[#E54D3D] flex items-center justify-center shrink-0">
                <PhoneCall className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[16px] font-extrabold text-slate-900 dark:text-slate-100 leading-none">
                  {h.num}
                </div>
                <div className="text-[12px] font-semibold text-slate-800 dark:text-slate-200 truncate mt-0.5">
                  {h.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {h.sub}
                </div>
              </div>
            </a>
          ))}
        </section>

        {/* Active Public Flood / Evacuation Advisories */}
        {activeAdvisories.length > 0 && (
          <section
            aria-label="Active Public Advisories"
            data-testid="citizen-active-advisories"
            className="rounded-2xl bg-rose-50/85 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-500/30 p-4 space-y-2.5"
          >
            <div className="flex items-center gap-2 font-display text-[14.5px] font-bold text-rose-900 dark:text-rose-200">
              <Megaphone className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
              <span>Active Evacuation &amp; Flood Advisories ({activeAdvisories.length})</span>
            </div>
            <div className="space-y-2">
              {activeAdvisories.slice(0, 3).map((adv) => {
                const title =
                  uiLang === "hi"
                    ? adv.title_hi || adv.title_en
                    : uiLang === "bn"
                      ? adv.title_bn || adv.title_en
                      : adv.title_en;
                const body =
                  uiLang === "hi"
                    ? adv.body_hi || adv.body_en
                    : uiLang === "bn"
                      ? adv.body_bn || adv.body_en
                      : adv.body_en;
                return (
                  <div
                    key={adv.id}
                    className="rounded-xl bg-white/90 dark:bg-[#111827]/90 border border-rose-200/70 dark:border-rose-500/20 px-3.5 py-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                      <span className="font-bold text-rose-700 dark:text-rose-300 uppercase">
                        {adv.severity} · {adv.target_block}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {adv.published_by}
                      </span>
                    </div>
                    <div className="mt-1 font-semibold text-[13.5px] text-slate-900 dark:text-slate-100">
                      {title}
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {body}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Two-column Citizen SOS Form + Nearest Open Relief Finder */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: SOS Submission Card */}
          <section
            aria-label="Send Citizen Distress Report"
            className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="font-display text-[20px] font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                  Send Distress Report to Control Room
                </h1>
                <p className="mt-0.5 text-[12.5px] text-slate-600 dark:text-slate-400">
                  Submit online or via simulated offline Twilio SMS in English, Hindi, or Bengali.
                  Phone numbers are masked automatically.
                </p>
              </div>
              <ShieldAlert className="w-6 h-6 text-[#E54D3D] shrink-0" aria-hidden="true" />
            </div>

            {/* Channel Switcher: Online Web SOS vs Offline SMS Gateway (Simulated Twilio) */}
            <div
              role="tablist"
              aria-label="Citizen SOS delivery channel"
              className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200/80 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={intakeChannel === "web"}
                data-testid="sos-tab-web"
                onClick={() => setIntakeChannel("web")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-bold transition-colors cursor-pointer ${
                  intakeChannel === "web"
                    ? "bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Web SOS Form</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={intakeChannel === "sms"}
                data-testid="sos-tab-sms"
                onClick={() => setIntakeChannel("sms")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-bold transition-colors cursor-pointer ${
                  intakeChannel === "sms"
                    ? "bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <Smartphone
                  className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>Offline SMS Gateway</span>
              </button>
            </div>

            {intakeChannel === "sms" ? (
              <SmsGatewaySimulator onSmsDelivered={onSmsDelivered} />
            ) : (
              <>
                {receipt && (
                  <div
                    data-testid="sos-receipt-banner"
                    role="status"
                    className="rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-500/30 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-[13px] font-bold text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>
                        Report Received &amp; Queued ({receipt.urgency} Priority · Ref #
                        {receipt.id.slice(0, 8)})
                      </span>
                    </div>
                    <p className="text-[12px] text-emerald-800 dark:text-emerald-300">
                      A human control-room operator has been alerted. Location logged:{" "}
                      <strong>{receipt.location ?? "Pending verification"}</strong>.
                    </p>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Location & 1-Tap GPS */}
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="sos-landmark-select"
                        className="text-[12.5px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#E54D3D]" aria-hidden="true" />
                        <span>Your Block / Nearest Landmark</span>
                      </label>
                      <button
                        type="button"
                        onClick={handleRequestGps}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950 text-[11.5px] font-semibold hover:bg-slate-800 dark:hover:bg-white transition-colors"
                      >
                        <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Use My GPS</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        id="sos-landmark-select"
                        value={selectedLandmark}
                        onChange={(e) => {
                          setSelectedLandmark(e.target.value);
                          setGpsCoords(null);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] text-slate-900 dark:text-slate-100"
                      >
                        {COASTAL_LANDMARKS.map((lm) => (
                          <option key={lm.name} value={lm.name}>
                            {lm.name} ({lm.block})
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        value={customLocation}
                        onChange={(e) => setCustomLocation(e.target.value)}
                        placeholder="Specific street, ward, or school (optional)"
                        aria-label="Specific street, ward, or school"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                      />
                    </div>

                    {gpsStatus && (
                      <p className="text-[11.5px] font-medium text-sky-800 dark:text-sky-300">
                        {gpsStatus}
                      </p>
                    )}
                  </div>

                  {/* Quick Emergency Situation Presets */}
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold text-slate-600 dark:text-slate-400">
                      Quick Situation Templates
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {HAZARD_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setMessageText(preset.template)}
                          className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[12px] font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                        >
                          + {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Message + Voice */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="sos-message-input"
                        className="text-[12.5px] font-bold text-slate-800 dark:text-slate-200"
                      >
                        Describe Your Emergency (EN / HI / BN)
                      </label>
                      <button
                        type="button"
                        onClick={toggleVoice}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold transition-colors ${
                          listening
                            ? "bg-[#E54D3D] text-white"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                        }`}
                      >
                        {listening ? (
                          <MicOff className="w-3.5 h-3.5" />
                        ) : (
                          <Mic className="w-3.5 h-3.5" />
                        )}
                        <span>{listening ? "Stop Mic" : "Speak SOS"}</span>
                      </button>
                    </div>

                    <textarea
                      id="sos-message-input"
                      rows={3}
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      placeholder="Describe water level, people stranded, injuries, or needed rescue boat / medical help..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-[13.5px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#E54D3D]/25"
                    />
                  </div>

                  {/* People Count + Injury Check */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="sos-people-count"
                        className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Number of People Needing Help
                      </label>
                      <input
                        id="sos-people-count"
                        type="number"
                        min={1}
                        max={200}
                        value={peopleCount}
                        onChange={(e) => setPeopleCount(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] text-slate-900 dark:text-slate-100 tabular-nums"
                      />
                    </div>
                    <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 px-3.5 py-2.5 cursor-pointer self-end">
                      <input
                        type="checkbox"
                        checked={hasInjury}
                        onChange={(e) => setHasInjury(e.target.checked)}
                        className="w-4 h-4 accent-[#E54D3D]"
                      />
                      <span className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-200">
                        Someone is injured / medical emergency
                      </span>
                    </label>
                  </div>

                  {formError && (
                    <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/30 px-3 py-2 text-[12px] font-medium text-rose-800 dark:text-rose-200">
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid="submit-citizen-sos-btn"
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#C62828] hover:bg-[#B71C1C] text-white font-display text-[14.5px] font-bold transition-colors disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {submitting ? "Sending SOS to Control Room..." : "Send SOS Alert Now"}
                    </span>
                  </button>
                </form>
              </>
            )}
          </section>

          {/* Right: Nearest Shelters/Hospitals + Live Coastal Weather */}
          <div className="lg:col-span-5 space-y-5">
            <CoastalWeatherWidget weather={weather} t={t} />

            <section
              aria-label="Nearest Open Shelters and Hospitals"
              data-testid="citizen-nearest-relief"
              className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Navigation
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-slate-100">
                    Nearest Open Relief Centers
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                  Near {selectedLandmark}
                </span>
              </div>

              {/* Top 3 Quick Corridor Cards */}
              <div className="grid grid-cols-1 gap-2">
                {nearestLegs.map((leg) => {
                  const available = Math.max(
                    0,
                    leg.resource.total_capacity - leg.resource.occupied_count,
                  );
                  const pct = computeOccupancyPct(
                    leg.resource.occupied_count,
                    leg.resource.total_capacity,
                  );
                  return (
                    <div
                      key={leg.resource.id}
                      className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                          Nearest {leg.type}
                        </span>
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                          {leg.distanceKm} km · ~{leg.etaMinutes} min
                        </span>
                      </div>
                      <div className="font-semibold text-[13.5px] text-slate-900 dark:text-slate-100">
                        {leg.resource.name}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-600 dark:text-slate-400">
                        <span>{leg.resource.suppliesSummary}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-mono">
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                          {available} open / {leg.resource.total_capacity}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {pct}% occupied · {leg.resource.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Additional Nearby Centers */}
              {rankedSheltersAndHospitals.length > 3 && (
                <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Building2 className="w-3 h-3" aria-hidden="true" />
                    <span>Other Nearby Relief Stations</span>
                  </div>
                  {rankedSheltersAndHospitals.slice(3, 6).map(({ resource, distanceKm }) => (
                    <div
                      key={resource.id}
                      className="flex items-center justify-between gap-2 text-[12px] py-1"
                    >
                      <span className="text-slate-800 dark:text-slate-200 truncate">
                        {resource.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {distanceKm} km · {resource.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Live Google Maps Grounding Verification (Gemini gemini-4-hydrogen + googleMaps) */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-indigo-700 dark:text-indigo-300">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Verify Live Open Places on Google Maps</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      {
                        focus: "hospitals",
                        label: "Hospitals Nearby",
                        q: `Find open hospitals and emergency medical clinics near ${selectedLandmark}`,
                      },
                      {
                        focus: "shelters",
                        label: "Safe Shelters",
                        q: `Find flood shelters and safe community halls near ${selectedLandmark}`,
                      },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.focus}
                      type="button"
                      disabled={mapsLoading}
                      onClick={async () => {
                        setMapsLoading(true);
                        setMapsError(null);
                        try {
                          const res = await queryGoogleMapsGrounding({
                            query: btn.q,
                            latitude: referenceCoords.lat,
                            longitude: referenceCoords.lng,
                            focus: btn.focus,
                            location_label: selectedLandmark,
                          });
                          setMapsResult(res);
                        } catch (err) {
                          setMapsError(
                            err instanceof Error ? err.message : "Could not check Google Maps.",
                          );
                        } finally {
                          setMapsLoading(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200/80 dark:border-indigo-500/30 px-2.5 py-1.5 text-[11.5px] font-semibold text-indigo-800 dark:text-indigo-200 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {mapsLoading && (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      )}
                      <span>{btn.label}</span>
                    </button>
                  ))}
                </div>

                {mapsError && (
                  <p className="text-[11.5px] text-rose-700 dark:text-rose-300">{mapsError}</p>
                )}

                {mapsResult && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2">
                    <p className="text-[12px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {mapsResult.answer_text}
                    </p>
                    {mapsResult.places.length > 0 && (
                      <div className="space-y-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
                        {mapsResult.places.map((place) => {
                          const safeHref = sanitizeExternalMapsUrl(place.uri);
                          if (!safeHref) return null;
                          return (
                            <a
                              key={safeHref}
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5 text-[12px] font-semibold text-indigo-700 dark:text-indigo-300 hover:border-indigo-400 transition-colors"
                            >
                              <span className="truncate">{place.title}</span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
