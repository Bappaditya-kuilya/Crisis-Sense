import React, { useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  ChevronDown,
  ChevronRight,
  Home,
  Layers,
  ListChecks,
  MapPin,
  Megaphone,
  MessageSquare,
  Settings,
  ShieldCheck,
  Siren,
  X,
} from "lucide-react";
import { CrisisSenseLogo } from "./CrisisSenseLogo";
import type { UiDictionary } from "../i18n/translations";

export type NavSection =
  | "dashboard"
  | "map"
  | "queue"
  | "chat"
  | "resources"
  | "advisories"
  | "analytics"
  | "simulation"
  | "settings";

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  onOpenCitizenSos: () => void;
  t: UiDictionary;
  geminiConnected: boolean;
  forceFallback: boolean;
  pendingVerifyCount: number;
  activeAdvisoryCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const SIDEBAR_BG_IMAGE = "/src/assets/images/sidebar_rescue_boat_1796741598803.jpg";
const EXTRA_SECTIONS: ReadonlySet<NavSection> = new Set([
  "chat",
  "resources",
  "advisories",
  "settings",
]);

export function Sidebar({
  activeSection,
  onSelect,
  onOpenCitizenSos,
  t,
  geminiConnected,
  forceFallback,
  pendingVerifyCount,
  activeAdvisoryCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [extrasOpen, setExtrasOpen] = useState(() => EXTRA_SECTIONS.has(activeSection));

  // Auto-expand when navigating to a section nested inside "Extras" — via
  // render-phase state adjustment instead of an effect.
  const [prevActiveSection, setPrevActiveSection] = useState(activeSection);
  if (activeSection !== prevActiveSection) {
    setPrevActiveSection(activeSection);
    if (EXTRA_SECTIONS.has(activeSection)) {
      setExtrasOpen(true);
    }
  }

  const coreItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "dashboard", label: t.navDashboard, icon: Home },
    { id: "map", label: t.navLiveMap, icon: MapPin },
    {
      id: "queue",
      label: t.navQueue,
      icon: ListChecks,
      badge: pendingVerifyCount > 0 ? pendingVerifyCount : undefined,
    },
    { id: "simulation", label: t.navSimulation, icon: Layers },
    { id: "analytics", label: t.navAnalytics, icon: BarChart3 },
  ];

  const extraItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "chat", label: t.navChat, icon: MessageSquare },
    { id: "resources", label: t.navResources, icon: Building2 },
    {
      id: "advisories",
      label: t.navAdvisories,
      icon: Megaphone,
      badge: activeAdvisoryCount > 0 ? activeAdvisoryCount : undefined,
    },
    { id: "settings", label: t.navSettings, icon: Settings },
  ];

  const isGeminiActive = geminiConnected && !forceFallback;

  const renderNavItem = (item: {
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }) => {
    const Icon = item.icon;
    const isActive = activeSection === item.id;
    return (
      <button
        key={item.id}
        type="button"
        data-testid={`nav-item-${item.id}`}
        onClick={() => {
          onSelect(item.id);
          onCloseMobile();
        }}
        aria-current={isActive ? "page" : undefined}
        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium transition-colors whitespace-nowrap ${
          isActive
            ? "bg-white/10 text-white shadow-sm ring-1 ring-white/10"
            : "text-slate-300 hover:text-white hover:bg-white/[0.06]"
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-[17px] h-[17px] shrink-0 ${
              isActive ? "text-[#E54D3D]" : "text-slate-400"
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
        </span>
        {item.badge !== undefined && (
          <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-300">
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const content = (
    <aside className="relative flex flex-col w-[236px] h-full bg-[#121720] dark:bg-[#090E16] text-slate-200 select-none overflow-hidden shrink-0 border-r border-white/5">
      {/* Subtle monochrome rescue-boat documentary backdrop at bottom */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 overflow-hidden">
        <img
          src={SIDEBAR_BG_IMAGE}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-bottom opacity-30 grayscale"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D1117]/90 via-[#121720]/75 to-[#121720]" />
      </div>

      {/* Brand header */}
      <div className="relative z-10 px-5 pt-6 pb-4 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <CrisisSenseLogo className="w-8 h-8 shrink-0" />
            <span className="font-display text-[18px] font-bold tracking-tight text-white">
              {t.brand}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[12px] text-slate-300">
            <Activity
              className={`w-3.5 h-3.5 ${isGeminiActive ? "text-emerald-400" : "text-amber-400"}`}
              aria-hidden="true"
            />
            <span>{isGeminiActive ? t.operational : t.fallbackShort}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav
        className="relative z-10 flex-1 px-3 py-1 space-y-0.5 overflow-y-auto"
        aria-label="Main Navigation"
      >
        <div className="px-3.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
          Core Triage
        </div>
        {coreItems.map(renderNavItem)}

        <div className="pt-3 mt-2 border-t border-white/10">
          <button
            type="button"
            data-testid="sidebar-extras-toggle"
            aria-expanded={extrasOpen}
            onClick={() => setExtrasOpen((prev) => !prev)}
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-[11.5px] font-semibold uppercase tracking-wider text-slate-300 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <span>Extras ({extraItems.length})</span>
            {extrasOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            )}
          </button>
          {extrasOpen && (
            <div className="mt-0.5 space-y-0.5" data-testid="sidebar-extras-list">
              {extraItems.map(renderNavItem)}
            </div>
          )}
        </div>
      </nav>

      {/* Public Citizen SOS Mode Launcher + Pipeline Status */}
      <div className="relative z-10 p-3.5 mt-auto space-y-2.5">
        <button
          type="button"
          data-testid="open-citizen-sos-btn"
          onClick={() => {
            onOpenCitizenSos();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#C62828] hover:bg-[#B71C1C] text-white px-3.5 py-2.5 text-[12.5px] font-bold transition-colors shadow-xs cursor-pointer whitespace-nowrap"
        >
          <Siren className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.citizenSosPortal}</span>
        </button>

        <div className="rounded-xl bg-[#1A212E]/85 backdrop-blur-sm border border-white/10 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-[12px] font-medium text-slate-100">
            <ShieldCheck
              className={`w-4 h-4 shrink-0 ${
                isGeminiActive ? "text-emerald-400" : "text-amber-400"
              }`}
              aria-hidden="true"
            />
            <span>{t.systemOnline}</span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400 pl-6">
            {isGeminiActive ? t.geminiConnected : t.deterministicFallback}
          </p>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
