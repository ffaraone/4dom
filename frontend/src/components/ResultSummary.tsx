import { Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { cx } from "@/utils/cx";
import type { GameResult } from "../api/types";
import { resultText } from "../domino/describe";
import { PAIR_COLORS } from "./Table";

/** How the hand ended, as the engine reports it (Play tab and end of a replay, F3.9). */
export function ResultSummary({ result, players }: { result: GameResult; players: string[] }) {
  const { t } = useTranslation();
  const text = resultText(result, players, t);
  return (
    <div className="result flex gap-4 rounded-xl bg-secondary p-4 ring-1 ring-secondary ring-inset">
      <FeaturedIcon icon={Trophy} color="brand" theme="light" size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="text-md font-semibold text-primary">{text.title}</h3>
        <p className="text-sm text-secondary">{text.summary}</p>
        <ul className="mt-2 flex flex-col gap-2 text-sm">
          {text.pairs.map(({ pair, label, detail, winner }) => (
            <li key={pair} className="flex flex-col">
              <span
                className={cx(
                  "flex items-center gap-2",
                  winner ? "font-semibold text-primary" : "text-secondary",
                )}
              >
                <span className="pair-dot" style={{ background: PAIR_COLORS[pair] }} />
                {label}
                {winner && <Trophy className="size-3.5 text-fg-brand-primary" aria-hidden />}
              </span>
              <span className="pl-4 text-xs text-tertiary">{detail}</span>
            </li>
          ))}
          <li className="border-t border-secondary pt-2 font-semibold text-primary">
            {text.total}
          </li>
        </ul>
      </div>
    </div>
  );
}
