/**
 * Translations of the UI (i18next). English (`locales/en.json`) is the source of truth; the
 * other catalogues must have the same keys (checked by `catalogue.test.ts`).
 *
 * Adding a language: a catalogue in `locales/`, an entry in `SUPPORTED_LANGUAGES` and
 * `LANGUAGE_NAMES`, and the same tag in `backend/app/core/i18n.py`.
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import type { Language } from "../api/types";
import { BRAND } from "../brand/brand";
import en from "./locales/en.json";
import esES from "./locales/es-ES.json";

export type { Language };
export const SUPPORTED_LANGUAGES: readonly Language[] = ["en", "es-ES"];
export const DEFAULT_LANGUAGE: Language = "en";
/** Each language by its own name, as shown in the selector. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  "es-ES": "Español (España)",
};
export const STORAGE_KEY = "4dom.lang";

/** The supported language for a BCP 47 tag: exact match first, then the same primary language. */
export function matchLanguage(tag: string | null | undefined): Language | null {
  if (!tag) return null;
  const lower = tag.replace("_", "-").toLowerCase();
  const exact = SUPPORTED_LANGUAGES.find((l) => l.toLowerCase() === lower);
  if (exact) return exact;
  const primary = lower.split("-")[0];
  return SUPPORTED_LANGUAGES.find((l) => l.split("-")[0].toLowerCase() === primary) ?? null;
}

/**
 * The language to show: the account's choice, then this device's last choice, then the
 * browser's preferred languages, then English.
 */
export function resolveLanguage(sources: {
  user?: string | null;
  stored?: string | null;
  browser?: readonly string[];
}): Language {
  return (
    matchLanguage(sources.user) ??
    matchLanguage(sources.stored) ??
    (sources.browser ?? []).map(matchLanguage).find((l) => l !== null) ??
    DEFAULT_LANGUAGE
  );
}

function storedLanguage(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null; // storage disabled
  }
}

/** Resolve with what this device knows (storage and browser). */
export function detectLanguage(userLanguage?: string | null): Language {
  const nav = globalThis.navigator;
  return resolveLanguage({
    user: userLanguage,
    stored: storedLanguage(),
    browser: nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [],
  });
}

/** Show the UI in `lang` and remember it on this device. Does not touch the account. */
export async function applyLanguage(lang: Language): Promise<void> {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, lang);
  } catch {
    // storage disabled: the choice lasts until the page is reloaded
  }
  if (globalThis.document) document.documentElement.lang = lang;
  if (i18next.language !== lang) await i18next.changeLanguage(lang);
}

export const resources = {
  en: { translation: en },
  "es-ES": { translation: esES },
} as const;

void i18next.use(initReactI18next).init({
  resources,
  lng: detectLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  load: "currentOnly",
  // React escapes; every string may name the platform as {{brand}}
  interpolation: { escapeValue: false, defaultVariables: { brand: BRAND.name } },
  returnNull: false,
});
if (globalThis.document) document.documentElement.lang = i18next.language;

export default i18next;
