/**
 * Moves and results in words, for the Replay panel, the result block and the video's
 * captions and end card (F4.5, F4.6). Every string comes from the catalogue through `t`.
 */
import type { TFunction } from "i18next";
import type { Game, GameResult } from "../api/types";
import { SEAT_KEYS, tileKey } from "../api/types";

/** The player's name, or the seat's short name when it has none. */
export const playerName = (game: Game, seat: number, t: TFunction): string =>
  game.players[seat] || t(`seatsShort.${SEAT_KEYS[seat]}`);

/** The player an end grows towards: end 0 the opener's partner, end 1 the opener. */
const towards = (game: Game, end: number) =>
  game.players[end === 0 ? (game.first_seat + 2) % 4 : game.first_seat];

/** "Ana opens with 6-6", "Luis plays 6-4 towards Marta", "Pablo passes". */
export function describeMove(game: Game, i: number, t: TFunction): string {
  const m = game.moves[i];
  const name = playerName(game, m.seat, t);
  if (!m.tile) return t("game.replay.passes", { name });
  if (i === 0) return t("game.replay.opens", { name, tile: tileKey(m.tile) });
  return t("game.replay.plays", {
    name,
    tile: tileKey(m.tile),
    towards: towards(game, m.end ?? 0),
  });
}

export interface ResultText {
  /** "Domino!" / "Blocked game" */
  title: string;
  /** who won and how many points */
  summary: string;
  pairs: { pair: number; label: string; detail: string; winner: boolean }[];
  total: string;
}

/** How the hand ended, as the engine reports it (F3.9), in words. */
export function resultText(result: GameResult, players: string[], t: TFunction): ResultText {
  const pairName = (pair: number) => t("game.pair", { a: players[pair], b: players[pair + 2] });
  const pips = result.pips_per_seat;
  const pairPips = [0, 1].map((pair) => pips[pair] + pips[pair + 2]);
  return {
    title: result.kind === "domino" ? t("game.result.domino") : t("game.result.blocked"),
    summary:
      result.winner_pair === null
        ? t("game.result.tie")
        : result.winner_seat !== null
          ? t("game.result.winWentOut", {
              pair: pairName(result.winner_pair),
              count: result.points,
              player: players[result.winner_seat],
            })
          : t("game.result.win", { pair: pairName(result.winner_pair), count: result.points }),
    pairs: [0, 1].map((pair) => ({
      pair,
      label: t("game.result.pairPips", { pair: pairName(pair), count: pairPips[pair] }),
      detail: [pair, pair + 2]
        .map((s) => t("game.result.pipsLeft", { player: players[s], count: pips[s] }))
        .join(" · "),
      winner: result.winner_pair === pair,
    })),
    total: t("game.result.totalPips", { count: pairPips[0] + pairPips[1] }),
  };
}
