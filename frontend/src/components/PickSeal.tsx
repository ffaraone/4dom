/**
 * Capicúa Picks: games and videos an admin chose (specs/access-policy.md). The seal is the
 * brand's (`brand/capicua-pick.svg`), shown on cards, pages and the Explore shelf.
 */
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/base/badges/badges";
import { cx } from "@/utils/cx";
import { PICK_SEAL_URL } from "../brand/brand";

const SIZES = { xs: "size-4", sm: "size-6", md: "size-11", lg: "size-16" } as const;

/** The seal alone; it carries its name for screen readers and on hover, unless decorative. */
export function PickSeal({
  size = "md",
  className,
  decorative = false,
}: {
  size?: keyof typeof SIZES;
  className?: string;
  /** next to text that already says it: hidden from screen readers */
  decorative?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <img
      src={PICK_SEAL_URL}
      alt={decorative ? "" : t("picks.label")}
      title={decorative ? undefined : t("picks.label")}
      className={cx(SIZES[size], "shrink-0 drop-shadow-sm select-none", className)}
      draggable={false}
    />
  );
}

/** "Capicúa Pick", with a small seal: next to the Public badge on a game or video page. */
export function PickBadge() {
  const { t } = useTranslation();
  return (
    <Badge type="pill-color" color="warning" size="sm">
      <span className="flex items-center gap-1">
        <img src={PICK_SEAL_URL} alt="" className="-my-0.5 size-4" draggable={false} />
        {t("picks.label")}
      </span>
    </Badge>
  );
}
