/**
 * The table after the first `position` moves of a game (F3.4), worked out from the `Game`
 * the API sends. No rules are applied here: the server has validated every move and set the
 * orientation of every placed tile, so a position is a prefix of that data. The result has
 * the shape of `GameState`, so `DominoTable` draws it as it is.
 *
 * `timeline.test.ts` checks every position of two sample games against `engine.replay`
 * (`replay-fixture.json`, written by backend/scripts/export_replay_fixture.py).
 */
import type { Game, GameState, Tile } from "../api/types";
import { sameTile } from "../api/types";

/** The order the table draws a hand in (heaviest first). Shared so the slots agree. */
export const sortHand = (hand: Tile[]) => [...hand].sort((a, b) => b[0] - a[0] || b[1] - a[1]);

/** Snapshot after `position` moves (0..N); null when the game has no state (setup). */
export function snapshotAt(game: Game, position: number): GameState | null {
  const final = game.state;
  if (!final) return null;
  const n = game.moves.length;
  const p = Math.max(0, Math.min(n, position));
  if (p === n) return final;

  const placed = final.placed.filter((t) => t.index < p);
  const hands = game.hands.map((hand) =>
    hand.filter((tile) => !placed.some((t) => sameTile(t.tile, tile))),
  );
  let ends: [number, number] | null = null;
  for (const t of placed) {
    if (!ends) ends = [t.outer, t.inner];
    else ends[t.end] = t.outer;
  }
  const passes = game.moves
    .slice(0, p)
    .filter((m) => m.tile === null)
    .map((m) => ({ seat: m.seat, thinking: m.thinking ?? "N" }));
  let consecutive = 0;
  for (let i = p - 1; i >= 0 && game.moves[i].tile === null; i--) consecutive++;

  return {
    status: "playing",
    first_seat: final.first_seat,
    current_seat: game.moves[p].seat,
    ends,
    hands,
    placed,
    passes,
    consecutive_passes: consecutive,
    forced_moves: final.forced_moves.filter((i) => i < p),
    // the replay table is never interactive
    forced: false,
    legal_moves: [],
    result: null,
  };
}

/** Every snapshot, 0..N. */
export function snapshots(game: Game): (GameState | null)[] {
  return Array.from({ length: game.moves.length + 1 }, (_, p) => snapshotAt(game, p));
}

/**
 * The hand slot a played tile leaves from, in a hand sorted as the table draws it. A
 * face-down hand always uses the middle slot: the real one would tell where the tile sat in
 * the sorted hand, and so something about the tiles still held.
 */
export function flightSlot(
  hand: Tile[],
  tile: Tile,
  faceUp: boolean,
): { slot: number; count: number } {
  const count = hand.length;
  if (!faceUp) return { slot: Math.floor((count - 1) / 2), count };
  const slot = sortHand(hand).findIndex((t) => sameTile(t, tile));
  return { slot: slot < 0 ? Math.floor((count - 1) / 2) : slot, count };
}
