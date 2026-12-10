import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Megaphone, Radio, Send, ShieldCheck } from "lucide-react";
import type { AdvisorySeverity, PublicAdvisory } from "../types/incident";
import type { UiLanguage } from "../i18n/translations";

interface AdvisoriesViewProps {
  advisories: PublicAdvisory[];
  uiLang: UiLanguage;
  operatorName: string;
  onPublishAdvisory: (params: {
    target_block: string;
    severity: AdvisorySeverity;
    title_en: string;
    title_hi: string;
    title_bn: string;
    body_en: string;
    body_hi: string;
    body_bn: string;
    published_by: string;
  }) => Promise<void>;
  onToggleAdvisory: (id: string, active: boolean) => Promise<void>;
}

const TARGET_BLOCKS = [
  "Digha & Mandarmani Coast",
  "Haldia & Durgachak",
  "Contai & Khejuri",
  "Tamluk & Nandigram",
  "Uluberia & Kolaghat",
  "All Purba Medinipur Blocks",
];

const ADVISORY_TEMPLATES = [
  {
    id: "digha-evac",
    label: "Coastal Surge Evacuation",
    target_block: "Digha & Mandarmani Coast",
    severity: "Red Evacuation" as AdvisorySeverity,
    title_en: "Immediate Coastal Evacuation — High Tide Surge Alert",
    title_hi: "तत्काल तटीय निकासी — उच्च ज्वार चेतावनी",
    title_bn: "জরুরি উপকূলীয় স্থানান্তর — জলোচ্ছ্বাস সতর্কতা",
    body_en:
      "Move immediately from low-lying coastal huts to Digha Multi-Purpose Cyclone Shelter or Mandarmani Relief Camp. Carry essential medicines and drinking water.",
    body_hi:
      "निचले तटीय क्षेत्रों से तुरंत दीघा मल्टी-पर्पस साइक्लोन शेल्टर या मंदारमणि राहत शिविर में जाएं। आवश्यक दवाइयां और पीने का पानी साथ रखें।",
    body_bn:
      "নিচু উপকূলীয় এলাকা থেকে অবিলম্বে দিঘা সাইক্লোন শেল্টার বা মন্দারমণি ত্রাণ শিবিরে চলে যান। জরুরি ওষুধ ও পানীয় জল সাথে রাখুন।",
  },
  {
    id: "haldia-flood",
    label: "Haldia Urban Flood Warning",
    target_block: "Haldia & Durgachak",
    severity: "Orange Warning" as AdvisorySeverity,
    title_en: "Urban Waterlogging Warning — Avoid Submerged Roads",
    title_hi: "शहरी जलभराव चेतावनी — डूबी सड़कों से बचें",
    title_bn: "শহরাঞ্চলে জলজমার সতর্কতা — জলমগ্ন রাস্তা এড়িয়ে চলুন",
    body_en:
      "Heavy rainfall has inundated Durgachak and Haldia Station feeder roads. Stay indoors on upper floors and report stranded families via Citizen SOS or 112.",
    body_hi:
      "भारी बारिश के कारण दुर्गाचक और हल्दिया स्टेशन की सड़कों पर पानी भर गया है। ऊपरी मंजिल पर सुरक्षित रहें और फंसे परिवारों की सूचना 112 या सिटिजन SOS पर दें।",
    body_bn:
      "ভারী বৃষ্টির ফলে দুর্গাচক ও হলদিয়া স্টেশন সংলগ্ন রাস্তায় জল জমেছে। উপরের তলায় নিরাপদে থাকুন এবং আটকে পড়া পরিবারের খবর 112 বা সিটিজেন SOS-এ জানান।",
  },
  {
    id: "contai-watch",
    label: "Embankment Watch Advisory",
    target_block: "Contai & Khejuri",
    severity: "Amber Watch" as AdvisorySeverity,
    title_en: "Embankment Monitoring — Prepare Emergency Go-Bag",
    title_hi: "तटबंध निगरानी — आपातकालीन बैग तैयार रखें",
    title_bn: "নদীবাঁধ পর্যবেক্ষণ — জরুরি ব্যাগ প্রস্তুত রাখুন",
    body_en:
      "Irrigation engineers are monitoring Khejuri and Contai embankments. Keep torches, phone power banks, and dry rations ready.",
    body_hi:
      "सिंचाई विभाग खेजुरी और कोंटाई तटबंधों की निगरानी कर रहा है। टॉर्च, पावर बैंक और सूखा राशन तैयार रखें।",
    body_bn:
      "সেচ দপ্তর খেজুরি ও কাঁথি নদীবাঁধ পর্যবেক্ষণ করছে। টর্চ, পাওয়ার ব্যাংক ও শুকনো খাবার প্রস্তুত রাখুন।",
  },
];

export function AdvisoriesView({
  advisories,
  uiLang,
  operatorName,
  onPublishAdvisory,
  onToggleAdvisory,
}: AdvisoriesViewProps) {
  const [targetBlock, setTargetBlock] = useState(TARGET_BLOCKS[0]);
  const [severity, setSeverity] = useState<AdvisorySeverity>("Orange Warning");
  const [titleEn, setTitleEn] = useState("");
  const [titleHi, setTitleHi] = useState("");
  const [titleBn, setTitleBn] = useState("");
  const [bodyEn, setBodyEn] = useState("");
  const [bodyHi, setBodyHi] = useState("");
  const [bodyBn, setBodyBn] = useState("");
  const [humanConfirmed, setHumanConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyToggleId, setBusyToggleId] = useState<string | null>(null);

  const applyTemplate = (tpl: (typeof ADVISORY_TEMPLATES)[number]) => {
    setTargetBlock(tpl.target_block);
    setSeverity(tpl.severity);
    setTitleEn(tpl.title_en);
    setTitleHi(tpl.title_hi);
    setTitleBn(tpl.title_bn);
    setBodyEn(tpl.body_en);
    setBodyHi(tpl.body_hi);
    setBodyBn(tpl.body_bn);
    setStatusMessage(null);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    if (!titleEn.trim() || !bodyEn.trim()) {
      setStatusMessage(
        "Enter at least an English headline and advisory message before publishing.",
      );
      return;
    }
    if (!humanConfirmed) {
      setStatusMessage("Confirm operator verification before broadcasting a public advisory.");
      return;
    }
    setSubmitting(true);
    try {
      await onPublishAdvisory({
        target_block: targetBlock,
        severity,
        title_en: titleEn.trim(),
        title_hi: titleHi.trim() || titleEn.trim(),
        title_bn: titleBn.trim() || titleEn.trim(),
        body_en: bodyEn.trim(),
        body_hi: bodyHi.trim() || bodyEn.trim(),
        body_bn: bodyBn.trim() || bodyEn.trim(),
        published_by: operatorName,
      });
      setTitleEn("");
      setTitleHi("");
      setTitleBn("");
      setBodyEn("");
      setBodyHi("");
      setBodyBn("");
      setHumanConfirmed(false);
      setStatusMessage(
        "Advisory broadcast live to Control Room, Notification Center, and Citizen SOS Portal.",
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Failed to publish advisory.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (adv: PublicAdvisory) => {
    setBusyToggleId(adv.id);
    try {
      await onToggleAdvisory(adv.id, !adv.active);
    } finally {
      setBusyToggleId(null);
    }
  };

  const activeCount = advisories.filter((a) => a.active).length;

  return (
    <div className="space-y-6" data-testid="advisories-view">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Multilingual Flood &amp; Evacuation Advisories
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
            Broadcast human-approved English, Hindi, and Bengali emergency bulletins directly to the
            Control Room and Citizen SOS Portal.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2 text-[12.5px] font-semibold text-rose-800 dark:text-rose-200 tabular-nums">
          <Radio className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
          <span>
            {activeCount} Active Broadcast{activeCount === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Composer Card */}
        <section
          aria-label="Broadcast New Public Advisory"
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 space-y-4"
        >
          <div className="flex items-center gap-2 font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100">
            <Megaphone className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
            <span>Draft Multilingual Alert</span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
              Quick Verified Templates (Auto-fills EN / HI / BN)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ADVISORY_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11.5px] font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  + {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handlePublish} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="adv-block"
                  className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Target Block / Zone
                </label>
                <select
                  id="adv-block"
                  value={targetBlock}
                  onChange={(e) => setTargetBlock(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] text-slate-900 dark:text-slate-100"
                >
                  {TARGET_BLOCKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="adv-severity"
                  className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Alert Severity
                </label>
                <select
                  id="adv-severity"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as AdvisorySeverity)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] text-slate-900 dark:text-slate-100"
                >
                  <option value="Red Evacuation">Red Evacuation</option>
                  <option value="Orange Warning">Orange Warning</option>
                  <option value="Amber Watch">Amber Watch</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="adv-title-en"
                className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Headline (English) *
              </label>
              <input
                id="adv-title-en"
                type="text"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="e.g. Immediate Coastal Evacuation — High Tide Surge"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="adv-body-en"
                className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Instructions (English) *
              </label>
              <textarea
                id="adv-body-en"
                rows={2}
                value={bodyEn}
                onChange={(e) => setBodyEn(e.target.value)}
                placeholder="Clear action guidance, nearest shelter names, and safety steps..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="adv-title-hi"
                  className="block text-[11.5px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  हिन्दी शीर्षक (Optional)
                </label>
                <input
                  id="adv-title-hi"
                  type="text"
                  value={titleHi}
                  onChange={(e) => setTitleHi(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="adv-title-bn"
                  className="block text-[11.5px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  বাংলা শিরোনাম (Optional)
                </label>
                <input
                  id="adv-title-bn"
                  type="text"
                  value={titleBn}
                  onChange={(e) => setTitleBn(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-500/30 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={humanConfirmed}
                onChange={(e) => setHumanConfirmed(e.target.checked)}
                data-testid="advisory-confirm-checkbox"
                className="mt-0.5 w-4 h-4 accent-[#E54D3D]"
              />
              <span className="text-[12px] font-medium text-amber-950 dark:text-amber-200 leading-snug">
                I confirm this alert has been verified by a human duty officer for prototype
                broadcast (never auto-triggered by AI).
              </span>
            </label>

            {statusMessage && (
              <p
                role="status"
                className="text-[12px] font-medium rounded-xl px-3 py-2 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
              >
                {statusMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              data-testid="publish-advisory-btn"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#E54D3D] hover:bg-[#CF3C2D] text-white text-[13px] font-semibold transition-colors disabled:opacity-50"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? "Broadcasting..." : "Publish Multilingual Advisory"}</span>
            </button>
          </form>
        </section>

        {/* Live Advisories Board */}
        <section aria-label="Published Advisories Feed" className="lg:col-span-7 space-y-3">
          {advisories.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-8 text-center text-[13px] text-slate-500 dark:text-slate-400">
              No advisories published yet. Use a verified template on the left to broadcast a
              multilingual bulletin.
            </div>
          ) : (
            advisories.map((adv) => {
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

              const sevColor =
                adv.severity === "Red Evacuation"
                  ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-500/30"
                  : adv.severity === "Orange Warning"
                    ? "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-500/30"
                    : "text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-500/30";

              return (
                <article
                  key={adv.id}
                  data-testid={`advisory-card-${adv.id}`}
                  className={`rounded-2xl bg-white dark:bg-[#111827] border p-4 shadow-xs space-y-2.5 transition-opacity ${
                    adv.active
                      ? "border-slate-200/90 dark:border-slate-700"
                      : "border-slate-200/60 dark:border-slate-800 opacity-70"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${sevColor}`}
                      >
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        <span>{adv.severity}</span>
                      </span>
                      <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
                        {adv.target_block}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={busyToggleId === adv.id}
                      onClick={() => handleToggle(adv)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11.5px] font-semibold transition-colors ${
                        adv.active
                          ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {adv.active ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Live · Mark Cleared</span>
                        </>
                      ) : (
                        <span>Cleared · Re-Activate</span>
                      )}
                    </button>
                  </div>

                  <div>
                    <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-slate-100">
                      {title}
                    </h2>
                    <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {body}
                    </p>
                  </div>

                  {/* Trilingual Parity Preview */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11.5px] text-slate-600 dark:text-slate-400">
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        हिन्दी:
                      </span>{" "}
                      {adv.title_hi || adv.title_en}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        বাংলা:
                      </span>{" "}
                      {adv.title_bn || adv.title_en}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck
                        className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      Published by {adv.published_by}
                    </span>
                    <span>
                      {new Date(adv.published_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </article>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
