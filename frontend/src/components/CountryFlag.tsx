/**
 * A country's flag, and its name (F8.21). The flags are SVGs from `country-flag-icons` (MIT),
 * not emoji, which Windows draws as two letters. Each flag is its own small chunk, loaded
 * when it is first shown.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cx } from "@/utils/cx";
import { countryName } from "../i18n/countries";

const FLAGS = import.meta.glob<string>("/node_modules/country-flag-icons/3x2/*.svg", {
  query: "?url",
  import: "default",
});

/** The loader of each flag, by country code. */
export const flagLoaders: Record<string, () => Promise<string>> = Object.fromEntries(
  Object.entries(FLAGS).map(([path, load]) => [path.slice(-6, -4), load]),
);

const loaded = new Map<string, string>();

function useFlag(code: string): string | undefined {
  const [url, setUrl] = useState(() => loaded.get(code));
  useEffect(() => {
    const cached = loaded.get(code);
    if (cached) {
      setUrl(cached);
      return;
    }
    let live = true;
    flagLoaders[code]?.()
      .then((u) => {
        loaded.set(code, u);
        if (live) setUrl(u);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [code]);
  return url;
}

export function Flag({ code, className }: { code: string; className?: string }) {
  const { i18n } = useTranslation();
  const url = useFlag(code);
  return (
    <span
      className={cx(
        "inline-block aspect-[3/2] h-3.5 shrink-0 overflow-hidden rounded-[2px] bg-secondary ring-1 ring-secondary",
        className,
      )}
    >
      {url && (
        <img src={url} alt={countryName(code, i18n.language)} className="size-full object-cover" />
      )}
    </span>
  );
}

/** "🇪🇸 Madrid, Spain", for profiles and people cards; nothing when neither is set. */
export function Place({
  city,
  country,
  className,
}: {
  city: string | null;
  country: string | null;
  className?: string;
}) {
  const { i18n } = useTranslation();
  if (!city && !country) return null;
  const text = [city, country && countryName(country, i18n.language)].filter(Boolean).join(", ");
  return (
    <span className={cx("flex min-w-0 items-center gap-1.5", className)}>
      {country && <Flag code={country} />}
      <span className="truncate">{text}</span>
    </span>
  );
}
