import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "@/utils/cx";

const TONES = {
  info: { icon: Info, box: "bg-secondary ring-secondary", fg: "text-fg-quaternary" },
  warning: {
    icon: TriangleAlert,
    box: "bg-warning-primary ring-utility-amber-200",
    fg: "text-fg-warning-primary",
  },
  error: {
    icon: CircleAlert,
    box: "bg-error-primary ring-error_subtle",
    fg: "text-fg-error-primary",
  },
};

/** A short message in a box: why the game cannot be played yet, a failed request… */
export function Notice({
  tone = "warning",
  children,
  className,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
  className?: string;
}) {
  const { icon: Icon, box, fg } = TONES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cx(
        "flex gap-3 rounded-lg p-3 text-sm text-secondary ring-1 ring-inset",
        box,
        tone,
        className,
      )}
    >
      <Icon className={cx("mt-0.5 size-4 shrink-0", fg)} aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
