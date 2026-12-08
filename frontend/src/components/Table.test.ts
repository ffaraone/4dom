import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Game, Tile } from "../api/types";
import { tileKey } from "../api/types";
import "../i18n";
import { preset } from "../domino/visibility";
import { DominoTable } from "./Table";

// a full deal: seat s holds the 7 tiles from index 7s
const ALL: Tile[] = [];
for (let a = 6; a >= 0; a--) for (let b = a; b >= 0; b--) ALL.push([a, b]);
const HANDS = [0, 1, 2, 3].map((s) => ALL.slice(7 * s, 7 * s + 7));

const game = {
  id: "g",
  title: "t",
  players: ["Ana", "Luis", "Marta", "Pablo"],
  hands: HANDS,
  first_seat: 0,
  moves: [],
  layout: {},
} as unknown as Game;

const render = (visibility?: ReturnType<typeof preset>) =>
  renderToStaticMarkup(createElement(DominoTable, { game, state: null, layout: {}, visibility }));

const backs = (svg: string) => (svg.match(/data-tile-back=""/g) ?? []).length;
const shows = (svg: string, tile: Tile) => svg.includes(`<title>${tileKey(tile)}</title>`);

describe("DominoTable hand visibility", () => {
  it("shows every hand face up by default", () => {
    const svg = render();
    expect(backs(svg)).toBe(0);
    for (const hand of HANDS) for (const tile of hand) expect(shows(svg, tile)).toBe(true);
  });

  it("draws a hidden hand as backs that give nothing away", () => {
    // south's view: east, north and west face down
    const svg = render(preset("seat", 0));
    expect(backs(svg)).toBe(21);
    for (const tile of HANDS[0]) expect(shows(svg, tile)).toBe(true);
    for (const seat of [1, 2, 3])
      for (const tile of HANDS[seat]) expect(shows(svg, tile)).toBe(false);
    // the pips drawn are south's only: one pip gradient circle per pip
    const pips = (svg.match(/fill="url\(#pip\)"/g) ?? []).length;
    const southPips = HANDS[0].reduce((n, [a, b]) => n + a + b, 0);
    expect(pips).toBe(southPips);
  });

  it("keeps the tile count of a hidden hand", () => {
    const short = { ...game, hands: [HANDS[0], HANDS[1].slice(0, 4), HANDS[2], HANDS[3]] };
    const svg = renderToStaticMarkup(
      createElement(DominoTable, {
        game: short,
        state: null,
        layout: {},
        visibility: [true, false, true, true],
      }),
    );
    expect(backs(svg)).toBe(4);
  });
});
