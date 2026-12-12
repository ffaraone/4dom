/** Dates, numbers and lists in the conventions of the current language (`Intl`). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

export function formatters(locale: string) {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const number = new Intl.NumberFormat(locale);
  const list = new Intl.ListFormat(locale, { style: "long", type: "conjunction" });
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  return {
    date: (d: Date | string) => date.format(new Date(d)),
    dateTime: (d: Date | string) => dateTime.format(new Date(d)),
    number: (n: number) => number.format(n),
    list: (items: string[]) => list.format(items),
    /** 0.42 → "42 %" in the locale's style */
    percent: (fraction: number) => percent.format(fraction),
  };
}

export type Formatters = ReturnType<typeof formatters>;

export function useFormat(): Formatters {
  const { i18n } = useTranslation();
  return useMemo(() => formatters(i18n.language), [i18n.language]);
}
