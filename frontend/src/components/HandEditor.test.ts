import { describe, expect, it } from "vitest";
import { ALL_TILES, sameTile } from "../api/types";
import { completeHand, seatToComplete, shuffleDeal } from "./HandEditor";

describe("completing the last hand", () => {
  it("fills the one short hand with the tiles nobody holds", () => {
    const dealt = shuffleDeal();
    const hands = dealt.map((h, s) => (s === 2 ? h.slice(0, 3) : h));
    expect(seatToComplete(hands)).toBe(2);
    const done = completeHand(hands, 2);
    expect(done.map((h) => h.length)).toEqual([7, 7, 7, 7]);
    expect(done[0]).toEqual(dealt[0]);
    for (const tile of ALL_TILES)
      expect(done.flat().filter((t) => sameTile(t, tile))).toHaveLength(1);
    // heaviest first, like the rest of the editor
    expect(done[2]).toEqual([...done[2]].sort((a, b) => b[0] - a[0] || b[1] - a[1]));
  });

  it("is offered only when exactly three hands are full", () => {
    const dealt = shuffleDeal();
    expect(seatToComplete(dealt)).toBeNull();
    expect(seatToComplete([dealt[0], dealt[1], [], []])).toBeNull();
    expect(seatToComplete([[], dealt[1], dealt[2], dealt[3]])).toBe(0);
  });
});
