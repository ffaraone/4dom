import { describe, expect, it } from "vitest";
import type { Game, GameState, Tile } from "../api/types";
import fixture from "./replay-fixture.json";
import { flightSlot, snapshotAt, snapshots } from "./timeline";

interface Sample {
  game: Game;
  states: GameState[];
}
const samples = (fixture as unknown as { games: Sample[] }).games;

/** The fields the replay table draws, as the engine reports them. */
const view = (s: GameState) => ({
  status: s.status,
  first_seat: s.first_seat,
  current_seat: s.current_seat,
  ends: s.ends,
  hands: s.hands,
  placed: s.placed,
  passes: s.passes.map((p) => ({ seat: p.seat, thinking: p.thinking })),
  consecutive_passes: s.consecutive_passes,
  forced_moves: s.forced_moves,
  result: s.result,
});

describe("snapshotAt", () => {
  it("has a domino and a blocked sample, both with passes", () => {
    expect(samples.map((s) => s.game.state?.result?.kind)).toEqual(["domino", "blocked"]);
    for (const s of samples) expect(s.game.moves.some((m) => m.tile === null)).toBe(true);
  });

  for (const [i, sample] of samples.entries()) {
    it(`matches engine.replay at every move of sample ${i + 1}`, () => {
      const { game, states } = sample;
      expect(states).toHaveLength(game.moves.length + 1);
      states.forEach((engine, p) => {
        const snap = snapshotAt(game, p);
        expect(snap, `position ${p}`).not.toBeNull();
        expect(view(snap!), `position ${p}`).toEqual(view(engine));
      });
    });
  }

  it("clamps the position and returns the final state at the end", () => {
    const { game } = samples[0];
    expect(snapshotAt(game, game.moves.length + 5)).toBe(game.state);
    expect(view(snapshotAt(game, -3)!)).toEqual(view(samples[0].states[0]));
  });

  it("has no snapshot while the setup is incomplete", () => {
    const game = { ...samples[0].game, state: null, moves: [] } as Game;
    expect(snapshotAt(game, 0)).toBeNull();
    expect(snapshots(game)).toEqual([null]);
  });

  it("gives one snapshot per position", () => {
    const { game } = samples[1];
    expect(snapshots(game)).toHaveLength(game.moves.length + 1);
  });
});

describe("flightSlot", () => {
  const hand: Tile[] = [
    [1, 0],
    [6, 6],
    [4, 2],
    [5, 3],
  ];
  it("uses the slot the table draws the tile in", () => {
    // drawn as 6-6, 5-3, 4-2, 1-0
    expect(flightSlot(hand, [6, 6], true)).toEqual({ slot: 0, count: 4 });
    expect(flightSlot(hand, [4, 2], true)).toEqual({ slot: 2, count: 4 });
    expect(flightSlot(hand, [1, 0], true)).toEqual({ slot: 3, count: 4 });
  });
  it("uses the middle slot for a face-down hand, whatever the tile", () => {
    for (const tile of hand) expect(flightSlot(hand, tile, false)).toEqual({ slot: 1, count: 4 });
    expect(flightSlot([[3, 3]], [3, 3], false)).toEqual({ slot: 0, count: 1 });
  });
});
