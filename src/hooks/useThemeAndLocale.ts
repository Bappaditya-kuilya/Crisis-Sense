import { useCallback, useEffect, useState } from "react";
import { TRANSLATIONS, type UiDictionary, type UiLanguage } from "../i18n/translations";

export type OperationalTheme = "light" | "dark";

const THEME_STORAGE_KEY = "crisissense_theme";
const LOCALE_STORAGE_KEY = "crisissense_locale";

/**
 * Maps internal UI language codes to valid BCP-47 `<html lang>` tags.
 */
export function htmlLangForLocale(lang: UiLanguage): "en" | "hi" | "bn" {
  if (lang === "hi") return "hi";
  if (lang === "bn") return "bn";
  return "en";
}

function readInitialTheme(): OperationalTheme {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function readInitialLocale(): UiLanguage {
  if (typeof window === "undefined") return "en";
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored === "hi" || stored === "bn" || stored === "en") return stored;
    return "en";
  } catch {
    return "en";
  }
}

export function useThemeAndLocale(): {
  theme: OperationalTheme;
  setTheme: React.Dispatch<React.SetStateAction<OperationalTheme>>;
  toggleTheme: () => void;
  uiLang: UiLanguage;
  setUiLang: React.Dispatch<React.SetStateAction<UiLanguage>>;
  t: UiDictionary;
} {
  const [theme, setTheme] = useState<OperationalTheme>(readInitialTheme);
  const [uiLang, setUiLang] = useState<UiLanguage>(readInitialLocale);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = htmlLangForLocale(uiLang);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, uiLang);
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [uiLang]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  return {
    theme,
    setTheme,
    toggleTheme,
    uiLang,
    setUiLang,
    t: TRANSLATIONS[uiLang],
  };
}
