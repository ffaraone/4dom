/**
 * Render sample positions to SVG without a browser: `npm run render-sample`.
 * Useful for checking the look of the table and for batch figure generation.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import type { Game, GameState, PlacedTile, Tile } from "../src/api/types";
import "../src/i18n"; // the table labels are translated (English without a browser)
import { DominoTable, type ThemeName } from "../src/components/Table";

type MoveSpec = [seat: number, tile: Tile | null, end?: 0 | 1];

/** Minimal replay (the real engine lives in the backend) just to build render input. */
function replay(hands: Tile[][], first: number, moves: MoveSpec[]): GameState {
  const h = hands.map((x) => [...x]);
  const placed: PlacedTile[] = [];
  const passes: { seat: number }[] = [];
  let ends: [number, number] | null = null;
  moves.forEach(([seat, tile, end], index) => {
    if (!tile) {
      passes.push({ seat });
      return;
    }
    h[seat] = h[seat].filter((t) => !(t[0] === tile[0] && t[1] === tile[1]));
    if (!ends) {
      ends = [tile[0], tile[1]];
      placed.push({
        index,
        seat,
        tile,
        end: 0,
        inner: tile[1],
        outer: tile[0],
        is_first: true,
        is_double: tile[0] === tile[1],
        thinking: (["N", "S", "M", "L"] as const)[index % 4],
      });
      return;
    }
    const e = end ?? 0;
    const inner = ends[e];
    const outer = tile[0] === inner ? tile[1] : tile[0];
    if (!tile.includes(inner))
      throw new Error(`move ${index + 1}: ${tile} does not match ${inner}`);
    ends[e] = outer;
    placed.push({
      index,
      seat,
      tile,
      end: e,
      inner,
      outer,
      is_first: false,
      is_double: tile[0] === tile[1],
      thinking: (["N", "S", "M", "L"] as const)[index % 4],
    });
  });
  const current = (moves.length ? moves[moves.length - 1][0] + 1 : first) % 4;
  return {
    status: "playing",
    first_seat: first,
    current_seat: current,
    ends,
    hands: h,
    placed,
    passes,
    consecutive_passes: 0,
    legal_moves: [],
    result: null,
  };
}

const hands: Tile[][] = [
  [
    [6, 6],
    [6, 4],
    [5, 3],
    [4, 2],
    [3, 3],
    [2, 0],
    [1, 0],
  ],
  [
    [6, 5],
    [6, 2],
    [5, 5],
    [4, 4],
    [3, 1],
    [2, 2],
    [0, 0],
  ],
  [
    [6, 3],
    [6, 1],
    [5, 4],
    [5, 1],
    [4, 0],
    [3, 2],
    [1, 1],
  ],
  [
    [6, 0],
    [5, 2],
    [5, 0],
    [4, 3],
    [4, 1],
    [3, 0],
    [2, 1],
  ],
];
const moves: MoveSpec[] = [
  [0, [6, 4]], // south opens: 6 towards north
  [1, [6, 5], 0],
  [2, [5, 4], 0],
  [3, [4, 3], 0],
  [0, [3, 3], 0],
  [1, [3, 1], 0],
  [2, [4, 0], 1],
  [3, [1, 0], 1],
  [0, [1, 1], 0],
  [1, [6, 1], 1],
  [2, [6, 0], 1],
  [3, [2, 1], 0],
  [0, [2, 0], 1],
  [1, [2, 2], 0],
  [2, [6, 2], 1],
  [3, [6, 3], 1],
  [0, [3, 2], 0],
  [1, [3, 0], 1],
  [2, [5, 0], 1],
  [3, [5, 5], 1],
  [0, [5, 3], 0],
  [1, [5, 2], 0],
  [2, [4, 2], 0],
  [3, [4, 4], 0],
];

const game = (title: string, theme: ThemeName, moveCount: number): [Game, GameState] => {
  const state = replay(hands, 0, moves.slice(0, moveCount));
  const g: Game = {
    id: "sample",
    owner_id: "x",
    title,
    players: ["Ana", "Bruno", "Carla", "Diego"],
    hands,
    first_seat: 0,
    rules: { blocked_tie: "starter_pair", enforce_pass: true, require_full_hands: true },
    moves: [],
    layout: { theme, show_numbers: true, table: { w: 22, h: 13 } },
    created_at: "",
    updated_at: "",
    state,
    state_error: null,
  };
  return [g, state];
};

mkdirSync("samples", { recursive: true });
const cases: [string, ThemeName, number][] = [
  ["opening", "green", 1],
  ["mid-game", "green", 11],
  ["late-game", "paper", moves.length],
];
for (const [name, theme, n] of cases) {
  const [g, state] = game(name, theme, n);
  const svg = renderToStaticMarkup(
    <DominoTable game={g} state={state} layout={g.layout} unit={40} interactive={false} />,
  );
  writeFileSync(`samples/${name}.svg`, '<?xml version="1.0" encoding="UTF-8"?>\n' + svg);
  console.log(`samples/${name}.svg`);
}
