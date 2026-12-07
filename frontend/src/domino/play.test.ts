import { describe, expect, it } from "vitest";
import type { LegalMove, PlacedTile } from "../api/types";
import { layoutLine } from "./layout";
import { distinctMoves, endForTile, nearestEnd } from "./play";

const opening = (seat: number, tile: [number, number]): PlacedTile => ({
  index: 0,
  seat,
  tile,
  end: 0,
  inner: tile[1],
  outer: tile[0],
  is_first: true,
  is_double: tile[0] === tile[1],
  thinking: "N",
});

describe("nearestEnd", () => {
  it("south opens vertically: end 1 grows towards south, end 0 towards north", () => {
    const line = layoutLine([opening(0, [5, 3])]);
    expect(nearestEnd(line, 0)).toBe(1);
    expect(nearestEnd(line, 2)).toBe(0);
  });

  it("is end 0 when both ends are as far from the player", () => {
    const line = layoutLine([opening(0, [5, 5])]);
    expect(nearestEnd(line, 1)).toBe(0);
    expect(nearestEnd(line, 3)).toBe(0);
  });
});

describe("choosing the end", () => {
  const both: LegalMove[] = [
    { tile: [5, 1], end: 0 },
    { tile: [5, 1], end: 1 },
  ];

  it("plays a tile that fits one end only straight away", () => {
    expect(endForTile([5, 1], [{ tile: [5, 1], end: 1 }], [3, 5], 0)).toBe(1);
  });

  it("asks for the end when the ends show different numbers", () => {
    expect(
      endForTile(
        [5, 3],
        [
          { tile: [5, 3], end: 0 },
          { tile: [5, 3], end: 1 },
        ],
        [5, 3],
        0,
      ),
    ).toBeNull();
  });

  it("picks the preferred end when both ends show the same number", () => {
    expect(endForTile([5, 1], both, [5, 5], 1)).toBe(1);
    expect(endForTile([5, 1], both, [5, 5], 0)).toBe(0);
  });

  it("says when a tile does not fit", () => {
    expect(endForTile([2, 2], both, [5, 5], 0)).toBeUndefined();
  });

  it("lists one move per different result", () => {
    const legal: LegalMove[] = [...both, { tile: [6, 5], end: 0 }, { tile: [6, 5], end: 1 }];
    expect(distinctMoves(legal, [5, 5], 1)).toEqual([
      { tile: [5, 1], end: 1 },
      { tile: [6, 5], end: 1 },
    ]);
    // the opening: every tile at end 0, nothing to merge
    const open: LegalMove[] = [
      { tile: [6, 6], end: 0 },
      { tile: [5, 1], end: 0 },
    ];
    expect(distinctMoves(open, null, 1)).toEqual(open);
  });
});
