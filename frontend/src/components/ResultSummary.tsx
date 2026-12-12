import { Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { cx } from "@/utils/cx";
import type { GameResult } from "../api/types";
import { PAIR_COLORS } from "./Table";

/** How the hand ended, as the engine reports it (Play tab and end of a replay, F3.9). */
export function ResultSummary({ result, players }: { result: GameResult; players: string[] }) {
  const { t } = useTranslation();
  const pairName = (pair: number) => t("game.pair", { a: players[pair], b: players[pair + 2] });
  const pips = result.pips_per_seat;
  const pairPips = [0, 1].map((pair) => pips[pair] + pips[pair + 2]);
  const total = pairPips[0] + pairPips[1];
  return (
    <div className="result flex gap-4 rounded-xl bg-secondary p-4 ring-1 ring-secondary ring-inset">
      <FeaturedIcon icon={Trophy} color="brand" theme="light" size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="text-md font-semibold text-primary">
          {result.kind === "domino" ? t("game.result.domino") : t("game.result.blocked")}
        </h3>
        <p className="text-sm text-secondary">
          {result.winner_pair === null
            ? t("game.result.tie")
            : result.winner_seat !== null
              ? t("game.result.winWentOut", {
                  pair: pairName(result.winner_pair),
                  count: result.points,
                  player: players[result.winner_seat],
                })
              : t("game.result.win", { pair: pairName(result.winner_pair), count: result.points })}
        </p>
        <ul className="mt-2 flex flex-col gap-2 text-sm">
          {[0, 1].map((pair) => (
            <li key={pair} className="flex flex-col">
              <span
                className={cx(
                  "flex items-center gap-2",
                  result.winner_pair === pair ? "font-semibold text-primary" : "text-secondary",
                )}
              >
                <span className="pair-dot" style={{ background: PAIR_COLORS[pair] }} />
                {t("game.result.pairPips", { pair: pairName(pair), count: pairPips[pair] })}
                {result.winner_pair === pair && (
                  <Trophy className="size-3.5 text-fg-brand-primary" aria-hidden />
                )}
              </span>
              <span className="pl-4 text-xs text-tertiary">
                {[pair, pair + 2]
                  .map((s) => t("game.result.pipsLeft", { player: players[s], count: pips[s] }))
                  .join(" · ")}
              </span>
            </li>
          ))}
          <li className="border-t border-secondary pt-2 font-semibold text-primary">
            {t("game.result.totalPips", { count: total })}
          </li>
        </ul>
      </div>
    </div>
  );
}
