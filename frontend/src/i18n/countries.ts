/**
 * The countries of a profile (F8.21). Only ISO 3166-1 alpha-2 codes are stored; names come
 * from the browser in the UI language. `countries.json` is generated from the backend's list
 * (backend/scripts/export_countries.py).
 */
import codes from "./countries.json";

export const COUNTRY_CODES: readonly string[] = codes;

const namers = new Map<string, Intl.DisplayNames | null>();

function namer(locale: string): Intl.DisplayNames | null {
  if (!namers.has(locale)) {
    try {
      namers.set(locale, new Intl.DisplayNames([locale], { type: "region" }));
    } catch {
      namers.set(locale, null);
    }
  }
  return namers.get(locale) ?? null;
}

/** The country's name in `locale`, or its code when the browser has no name for it. */
export function countryName(code: string, locale: string): string {
  return namer(locale)?.of(code) ?? code;
}

export interface Country {
  code: string;
  name: string;
}

/** Every country, named in `locale` and sorted the way that language sorts. */
export function countries(locale: string): Country[] {
  const collator = new Intl.Collator(locale);
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, locale) })).sort((a, b) =>
    collator.compare(a.name, b.name),
  );
}
