/** Star ratings (F8.26–F8.28): shown on cards, pages and profiles, given on games and videos. */
import { Star } from "lucide-react";
import { useState } from "react";
import { Radio, RadioGroup } from "react-aria-components";
import { useTranslation } from "react-i18next";
import { cx } from "@/utils/cx";
import { type ItemRating, MAX_STARS, type RatingSummary } from "../api/types";
import { useFormat } from "../i18n/format";

const STARS = Array.from({ length: MAX_STARS }, (_, i) => i + 1);

const SIZES = { sm: "size-3.5", md: "size-4", lg: "size-6" } as const;
type Size = keyof typeof SIZES;

function StarRow({ size, className }: { size: Size; className: string }) {
  return (
    <span className={cx("flex gap-0.5", className)}>
      {STARS.map((n) => (
        <Star key={n} className={cx(SIZES[size], "shrink-0 fill-current")} aria-hidden />
      ))}
    </span>
  );
}

/** Five stars filled up to `value` (fractions too), for reading only. */
export function Stars({ value, size = "md" }: { value: number; size?: Size }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const fill = Math.max(0, Math.min(1, value / MAX_STARS)) * 100;
  return (
    <span
      role="img"
      aria-label={t("rating.stars", { value: fmt.decimal(value) })}
      className="relative inline-flex w-max"
    >
      <StarRow size={size} className="text-fg-quaternary/40" />
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill}%` }}>
        <StarRow size={size} className="text-fg-warning-secondary" />
      </span>
    </span>
  );
}

/** "★★★★☆ 4.5 (12)", or "No ratings yet"; for cards and profiles. */
export function RatingLine({
  rating,
  size = "sm",
  className,
}: {
  rating: RatingSummary;
  size?: Size;
  className?: string;
}) {
  const { t } = useTranslation();
  const fmt = useFormat();
  if (rating.average === null)
    return <span className={cx("text-xs text-quaternary", className)}>{t("rating.none")}</span>;
  return (
    <span className={cx("flex items-center gap-1.5 text-xs text-tertiary", className)}>
      <Stars value={rating.average} size={size} />
      <span className="font-semibold text-secondary">{fmt.decimal(rating.average)}</span>
      <span>{t("rating.count", { count: rating.count, n: fmt.number(rating.count) })}</span>
    </span>
  );
}

/** Pick 1 to 5 stars; arrow keys move, hovering previews. */
export function StarInput({
  value,
  onChange,
  label,
  isDisabled,
}: {
  value: number | null;
  onChange: (stars: number) => void;
  label: string;
  isDisabled?: boolean;
}) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  return (
    <RadioGroup
      aria-label={label}
      orientation="horizontal"
      value={value ? String(value) : null}
      onChange={(v) => onChange(Number(v))}
      isDisabled={isDisabled}
      className="flex gap-0.5"
      onMouseLeave={() => setHover(null)}
    >
      {STARS.map((n) => (
        <Radio
          key={n}
          value={String(n)}
          aria-label={t("rating.give", { count: n })}
          onHoverStart={() => setHover(n)}
          className={({ isFocusVisible, isDisabled }) =>
            cx(
              "cursor-pointer rounded p-0.5 outline-focus-ring",
              isFocusVisible && "outline-2",
              isDisabled && "cursor-not-allowed opacity-50",
            )
          }
        >
          <Star
            aria-hidden
            className={cx(
              "size-6 transition-colors",
              n <= shown ? "fill-current text-fg-warning-secondary" : "text-fg-quaternary",
            )}
          />
        </Radio>
      ))}
    </RadioGroup>
  );
}

/**
 * A game's or video's rating on its page: the average and, for users who may rate it, the
 * stars to click and a way to take their rating back.
 */
export function RatingPanel({
  rating,
  onRate,
  error,
}: {
  rating: ItemRating;
  /** null removes the caller's rating */
  onRate: (stars: number | null) => Promise<void>;
  error?: string | null;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const rate = async (stars: number | null) => {
    setBusy(true);
    try {
      await onRate(stars);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-tertiary">{t("rating.title")}</span>
        <RatingLine rating={rating} size="md" />
      </div>
      {rating.can_rate && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-tertiary">
            {rating.mine ? t("rating.yours") : t("rating.rateThis")}
          </span>
          <span className="flex items-center gap-3">
            <StarInput
              value={rating.mine}
              onChange={(n) => void rate(n)}
              label={t("rating.rateThis")}
              isDisabled={busy}
            />
            {rating.mine !== null && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void rate(null)}
                className="rounded text-xs font-semibold text-tertiary underline-offset-2 outline-focus-ring hover:text-secondary hover:underline focus-visible:outline-2"
              >
                {t("rating.remove")}
              </button>
            )}
          </span>
        </div>
      )}
      {error && <p className="w-full text-sm text-error-primary">{error}</p>}
    </div>
  );
}
