import { Megaphone } from "lucide-react";
import type { PublicAdvisory } from "../types/incident";
import type { UiLanguage } from "../i18n/translations";

interface SosAdvisoriesSectionProps {
  advisories: PublicAdvisory[];
  uiLang: UiLanguage;
}

/** Active evacuation/flood advisories shown at the top of the citizen SOS portal. */
export function SosAdvisoriesSection({ advisories, uiLang }: SosAdvisoriesSectionProps) {
  if (advisories.length === 0) return null;
  const displayedAdvisories = advisories.slice(0, 3);
  return (
    <section
      aria-label="Active Public Advisories"
      data-testid="citizen-active-advisories"
      className="rounded-2xl bg-rose-50/85 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-500/30 p-4 space-y-2.5"
    >
      <div className="flex items-center gap-2 font-display text-[14.5px] font-bold text-rose-900 dark:text-rose-200">
        <Megaphone className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
        <span>Active Evacuation &amp; Flood Advisories ({advisories.length})</span>
      </div>
      <div className="space-y-2">
        {displayedAdvisories.map((adv) => {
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
  );
}
