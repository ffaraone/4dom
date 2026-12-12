import i18next from "i18next";
import { beforeAll, describe, expect, it } from "vitest";
import type { Game } from "../api/types";
import "../i18n";
import fixture from "./replay-fixture.json";
import { describeMove, resultText } from "./describe";

const games = (fixture as unknown as { games: { game: Game }[] }).games.map((s) => s.game);
const t = i18next.t;

beforeAll(() => i18next.changeLanguage("en"));

describe("describeMove", () => {
  const g = games[0];
  it("names the opening, a play towards a player and a pass", () => {
    expect(describeMove(g, 0, t)).toBe(`${g.players[0]} opens with 6-6`);
    const play = g.moves.findIndex((m, i) => i > 0 && m.tile);
    const m = g.moves[play];
    const towards = g.players[m.end === 0 ? (g.first_seat + 2) % 4 : g.first_seat];
    expect(describeMove(g, play, t)).toBe(
      `${g.players[m.seat]} plays ${m.tile![0]}-${m.tile![1]} towards ${towards}`,
    );
    const pass = g.moves.findIndex((x) => x.tile === null);
    expect(describeMove(g, pass, t)).toBe(`${g.players[g.moves[pass].seat]} passes`);
  });
});

describe("resultText", () => {
  it("gives the title, the winner and the pips of each pair", () => {
    for (const g of games) {
      const r = g.state!.result!;
      const text = resultText(r, g.players, t);
      expect(text.title).toBe(r.kind === "domino" ? "Domino!" : "Blocked game");
      expect(text.pairs.map((p) => p.winner)).toEqual([r.winner_pair === 0, r.winner_pair === 1]);
      const pips = r.pips_per_seat;
      expect(text.total).toContain(String(pips.reduce((a, b) => a + b, 0)));
    }
  });
});
