import { useTranslation } from "react-i18next";
import type { GameResult } from "../api/types";

/** How the hand ended, as the engine reports it (Play tab and end of a replay, F3.9). */
export function ResultSummary({ result, players }: { result: GameResult; players: string[] }) {
  const { t } = useTranslation();
  const pairName = (pair: number) => t("game.pair", { a: players[pair], b: players[pair + 2] });
  return (
    <div className="result">
      <h3>{result.kind === "domino" ? t("game.result.domino") : t("game.result.blocked")}</h3>
      <p>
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
      <ul className="muted small">
        {result.pips_per_seat.map((p, s) => (
          <li key={s}>{t("game.result.pipsLeft", { player: players[s], count: p })}</li>
        ))}
      </ul>
    </div>
  );
}
