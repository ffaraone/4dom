/**
 * Which end a tile goes to when the user picks it, with as few clicks as possible.
 *
 * A tile that fits one end only is played there. A tile that fits both ends is a real choice
 * only when the ends show different numbers; when they show the same number both placements
 * leave the same open numbers, so the tile goes to the end nearest the player, as a player
 * would lay it at a real table.
 */
import type { LegalMove, Tile } from "../api/types";
import { sameTile } from "../api/types";
import type { LineLayout } from "./layout";

/** Middle of the table edge where each seat sits (0 south, 1 east, 2 north, 3 west). */
function seatPoint(seat: number, table: { w: number; h: number }) {
  switch (seat % 4) {
    case 0:
      return { x: 0, y: table.h / 2 };
    case 1:
      return { x: table.w / 2, y: 0 };
    case 2:
      return { x: 0, y: -table.h / 2 };
    default:
      return { x: -table.w / 2, y: 0 };
  }
}

/** The open end closest to the seat; end 0 on a tie. */
export function nearestEnd(line: LineLayout, seat: number): 0 | 1 {
  const p = seatPoint(seat, line.table);
  const dist = (end: 0 | 1) => {
    const e = line.ends.find((x) => x.end === end);
    return e ? Math.hypot(e.x - p.x, e.y - p.y) : Infinity;
  };
  return dist(1) < dist(0) - 1e-9 ? 1 : 0;
}

/**
 * The moves that give different results: a tile that fits both ends, which show the same
 * number, appears once, on the end nearest the player.
 */
export function distinctMoves(
  legal: LegalMove[],
  ends: [number, number] | null,
  preferred: 0 | 1,
): LegalMove[] {
  const out: LegalMove[] = [];
  for (const m of legal) {
    const twin = out.findIndex(
      (o) => sameTile(o.tile, m.tile) && ends !== null && ends[o.end] === ends[m.end],
    );
    if (twin < 0) out.push(m);
    else if (m.end === preferred) out[twin] = m;
  }
  return out;
}

/**
 * Where `tile` goes when the user clicks it: the end, or null when the user must choose one
 * (it fits both ends and they show different numbers), or undefined when it does not fit.
 */
export function endForTile(
  tile: Tile,
  legal: LegalMove[],
  ends: [number, number] | null,
  preferred: 0 | 1,
): 0 | 1 | null | undefined {
  const options = distinctMoves(legal, ends, preferred).filter((m) => sameTile(m.tile, tile));
  if (options.length === 0) return undefined;
  return options.length === 1 ? options[0].end : null;
}
