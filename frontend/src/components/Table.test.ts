import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Game, GameState, Tile } from "../api/types";
import { tileKey } from "../api/types";
import "../i18n";
import { preset } from "../domino/visibility";
import { DominoTable, playerTags } from "./Table";
import { readable } from "./Tile";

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

describe("DominoTable replay overlay", () => {
  const renderWith = (replay: Parameters<typeof DominoTable>[0]["replay"], hidden = false) =>
    renderToStaticMarkup(
      createElement(DominoTable, {
        game,
        state: null,
        layout: {},
        visibility: hidden ? preset("seat", 0) : undefined,
        replay,
      }),
    );

  it("draws nothing extra without a replay", () => {
    const svg = renderWith(undefined);
    expect(svg).not.toContain("data-replay-thinking");
    expect(svg).not.toContain("data-replay-pass");
  });

  it("highlights the label of the player who is thinking", () => {
    const svg = renderWith({ thinking: { seat: 1 } });
    expect((svg.match(/data-replay-thinking=""/g) ?? []).length).toBe(1);
  });

  it("keeps a hidden hand face down while its player thinks", () => {
    const svg = renderWith({ thinking: { seat: 1 } }, true);
    expect(backs(svg)).toBe(21);
    for (const tile of HANDS[1]) expect(shows(svg, tile)).toBe(false);
  });

  it("leaves out a hidden tile and its thinking mark (the video draws it in flight)", () => {
    const placedGame = {
      ...game,
      moves: [{ seat: 0, tile: [6, 6], end: null, thinking: "L" }],
    } as unknown as Game;
    const state = {
      status: "playing",
      first_seat: 0,
      current_seat: 1,
      ends: [6, 6],
      hands: [HANDS[0].slice(1), HANDS[1], HANDS[2], HANDS[3]],
      placed: [
        {
          index: 0,
          seat: 0,
          tile: [6, 6],
          end: 0,
          inner: 6,
          outer: 6,
          is_first: true,
          is_double: true,
          thinking: "L",
        },
      ],
      passes: [],
      consecutive_passes: 0,
      forced_moves: [],
      forced: false,
      legal_moves: [],
      result: null,
    } as unknown as GameState;
    const draw = (replay?: Parameters<typeof DominoTable>[0]["replay"]) =>
      renderToStaticMarkup(
        createElement(DominoTable, { game: placedGame, state, layout: {}, replay }),
      );
    // who played it: off by default, south's initial when asked for
    expect(draw()).not.toContain('data-callout="player"');
    const tagged = renderToStaticMarkup(
      createElement(DominoTable, { game: placedGame, state, layout: { show_players: true } }),
    );
    expect(tagged).toMatch(/data-callout="player".*>A<\/text>/);
    expect(draw()).toContain("<title>1. ");
    expect(draw()).toContain(">L</text>");
    const svg = draw({ hidden: 0 });
    expect(svg).not.toContain("<title>1. ");
    // the legend still shows L; the mark on the tile is gone
    expect((svg.match(/>L<\/text>/g) ?? []).length).toBe(
      (draw().match(/>L<\/text>/g) ?? []).length - 1,
    );
  });

  it("announces a pass on the player's hand", () => {
    const svg = renderWith({ pass: { seat: 2 } });
    expect((svg.match(/data-replay-pass=""/g) ?? []).length).toBe(1);
    expect(svg).toContain(">pass</text>");
  });
});

describe("player tags", () => {
  const seats = ["S", "E", "N", "W"];
  it("are initials when they tell the players apart", () => {
    expect(playerTags(["Ana", "Luis", "Marta", "Pablo"], seats)).toEqual(["A", "L", "M", "P"]);
  });
  it("use more letters, then the seats, when they do not", () => {
    expect(playerTags(["Ana Ruiz", "Ana Gil", "Marta", "Pablo"], seats)).toEqual([
      "AR",
      "AG",
      "M",
      "P",
    ]);
    expect(playerTags(["Mar", "Mia", "Ana", "Pablo"], seats)).toEqual(["MA", "MI", "AN", "PA"]);
    expect(playerTags(["Ana", "Andrés", "Marta", "Pablo"], seats)).toEqual(seats);
    expect(playerTags(["Ana", "Ana", "", "Pablo"], seats)).toEqual(seats);
  });
});

describe("tile backs", () => {
  it("carry the whole logo, drawn once and used by every back", () => {
    const svg = render(preset("seat", 0));
    expect(svg.match(/id="tile-back-logo"/g)).toHaveLength(1);
    expect(svg.match(/href="#tile-back-logo"/g)).toHaveLength(21);
    // the logo's own ids are prefixed, so they cannot clash with the table's
    expect(svg).toContain('id="tile-back-logo-pipR"');
    expect(svg).not.toContain('id="pipR"');
  });

  it("never show the logo upside down", () => {
    expect([0, 90, 180, 270, -90, 360, 135].map(readable)).toEqual([0, 0, 180, 180, 180, 0, 180]);
  });
});
