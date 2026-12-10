import {
  Bell,
  Clock,
  LogIn,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { UiDictionary, UiLanguage } from "../i18n/translations";
import type { OperationalTheme } from "../hooks/useThemeAndLocale";

interface TopCommandHeaderProps {
  nowText: string;
  uiLang: UiLanguage;
  onUiLangChange: (lang: UiLanguage) => void;
  theme: OperationalTheme;
  onToggleTheme: () => void;
  isGeminiActive: boolean;
  bellBadgeCount: number;
  onOpenNotifications: () => void;
  onOpenMobileNav: () => void;
  operatorUser: {
    uid: string;
    displayName: string | null;
    email: string | null;
  } | null;
  operatorInitials: string;
  onOpenChat: () => void;
  onOpenSettings: () => void;
  t: UiDictionary;
}

export function TopCommandHeader({
  nowText,
  uiLang,
  onUiLangChange,
  theme,
  onToggleTheme,
  isGeminiActive,
  bellBadgeCount,
  onOpenNotifications,
  onOpenMobileNav,
  operatorUser,
  operatorInitials,
  onOpenChat,
  onOpenSettings,
  t,
}: TopCommandHeaderProps) {
  return (
    <header className="relative z-10 px-4 sm:px-7 pt-4 pb-2 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 sm:gap-5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-xl bg-white/90 dark:bg-[#111827]/90 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-1.5 text-[13px] sm:text-[13.5px] font-semibold text-slate-800 dark:text-slate-200 min-w-0">
          <MapPin
            className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">
            Purba Medinipur<span className="hidden sm:inline">, West Bengal</span>
          </span>
        </div>

        <div className="hidden md:flex items-center gap-1.5 text-[13px] text-slate-600 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
          <Clock
            className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0"
            aria-hidden="true"
          />
          <span>{nowText}</span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Language Switcher EN / HI / BN */}
        <div
          className="inline-flex items-center rounded-xl bg-white/85 dark:bg-[#111827]/90 backdrop-blur-xs border border-slate-200/90 dark:border-slate-700 p-0.5 text-[12px] font-semibold"
          role="group"
          aria-label="Interface language"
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
              data-testid={`lang-btn-${l.id}`}
              onClick={() => onUiLangChange(l.id)}
              aria-pressed={uiLang === l.id}
              className={`px-2 py-1 rounded-lg transition-colors whitespace-nowrap ${
                uiLang === l.id
                  ? "bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-950"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        {/* Light / Dark Operational Theme Toggle */}
        <button
          type="button"
          data-testid="theme-toggle-btn"
          onClick={onToggleTheme}
          aria-label={theme === "light" ? t.darkModeLabel : t.lightModeLabel}
          title={theme === "light" ? t.darkModeLabel : t.lightModeLabel}
          className="p-2 rounded-xl bg-white/90 dark:bg-[#111827]/90 border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors"
        >
          {theme === "light" ? (
            <Moon className="w-4 h-4" />
          ) : (
            <Sun className="w-4 h-4 text-amber-400" />
          )}
        </button>

        {/* Real Pipeline Status Text */}
        <div className="hidden xl:flex items-center gap-1.5 text-[12.5px] font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
          <ShieldCheck
            className={`w-4 h-4 shrink-0 ${
              isGeminiActive
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-amber-600 dark:text-amber-400"
            }`}
            aria-hidden="true"
          />
          <span>{isGeminiActive ? t.allSystemsNominal : t.fallbackActive}</span>
        </div>

        {/* Quick-Launch Gemini Command Chat Button */}
        <button
          type="button"
          data-testid="header-open-chat-btn"
          onClick={onOpenChat}
          aria-label={`AI Chat — ${t.navChat}`}
          title={t.navChat}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/90 dark:bg-[#111827]/90 border border-slate-200/90 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-[12px] font-semibold transition-colors cursor-pointer shrink-0"
        >
          <MessageSquare className="w-3.5 h-3.5 text-[#E54D3D]" aria-hidden="true" />
          <span className="hidden md:inline">AI Chat</span>
        </button>

        {/* Live Notification Center Bell Button */}
        <button
          type="button"
          data-testid="notification-bell-btn"
          onClick={onOpenNotifications}
          aria-label={`${t.notificationsTitle}: ${bellBadgeCount} items`}
          className="relative p-2 rounded-xl bg-white/90 dark:bg-[#111827]/90 border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors"
        >
          <Bell className="w-4 h-4" />
          {bellBadgeCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C62828] text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center">
              {bellBadgeCount}
            </span>
          )}
        </button>

        {/* Optional Operator Sign-In / Avatar */}
        {operatorUser ? (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Operator account and settings"
            title={operatorUser.email ?? "Signed-in Operator"}
            className="w-9 h-9 rounded-full bg-emerald-700 text-white font-display text-[12.5px] font-bold flex items-center justify-center border-2 border-white dark:border-slate-700 shadow-xs shrink-0"
          >
            {operatorInitials}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Operator sign-in and settings"
            title={t.signInOperator}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#18202C] dark:bg-slate-800 text-white text-[12px] font-semibold border border-white/10 hover:bg-slate-800 dark:hover:bg-slate-700 transition-colors shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t.signInOperator}</span>
          </button>
        )}
      </div>
    </header>
  );
}
