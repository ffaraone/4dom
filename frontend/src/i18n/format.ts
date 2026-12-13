/** Dates, numbers and lists in the conventions of the current language (`Intl`). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

export function formatters(locale: string) {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const number = new Intl.NumberFormat(locale);
  const decimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const list = new Intl.ListFormat(locale, { style: "long", type: "conjunction" });
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;
  const sizes = units.map(
    (unit) =>
      new Intl.NumberFormat(locale, {
        style: "unit",
        unit,
        unitDisplay: "short",
        maximumFractionDigits: 1,
      }),
  );
  return {
    date: (d: Date | string) => date.format(new Date(d)),
    dateTime: (d: Date | string) => dateTime.format(new Date(d)),
    number: (n: number) => number.format(n),
    /** one decimal: 4.5 → "4,5" in Spanish; for averages */
    decimal: (n: number) => decimal.format(n),
    list: (items: string[]) => list.format(items),
    /** 0.42 → "42 %" in the locale's style */
    percent: (fraction: number) => percent.format(fraction),
    /** a file size: 1 536 000 → "1.5 MB" (1 MB = 1024² bytes, as the server counts) */
    size: (bytes: number) => {
      let i = 0;
      let n = bytes;
      while (n >= 1024 && i < units.length - 1) {
        n /= 1024;
        i++;
      }
      return sizes[i].format(n);
    },
  };
}

export type Formatters = ReturnType<typeof formatters>;

export function useFormat(): Formatters {
  const { i18n } = useTranslation();
  return useMemo(() => formatters(i18n.language), [i18n.language]);
}
