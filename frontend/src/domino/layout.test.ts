import { describe, expect, it } from "vitest";
import type { PlacedTile } from "../api/types";
import { CALLOUT, layoutLine, placeCallouts, tileBounds } from "./layout";

const placed = (
  index: number,
  seat: number,
  tile: [number, number],
  end: 0 | 1,
  inner: number,
  outer: number,
  is_first = false,
): PlacedTile => ({
  index,
  seat,
  tile,
  end,
  inner,
  outer,
  is_first,
  is_double: tile[0] === tile[1],
  thinking: "N",
});

describe("opening tile", () => {
  it("south opens with a non-double: vertical, high number towards north (up)", () => {
    const { tiles, ends } = layoutLine([placed(0, 0, [6, 3], 0, 3, 6, true)]);
    const t = tiles[0];
    expect(t.cx).toBe(0);
    expect(t.cy).toBe(0);
    expect(t.angle).toBe(-90); // long axis pointing up
    expect(t.right).toBe(6); // "right" half lies in the direction of the angle, i.e. up
    expect(ends.find((e) => e.end === 0)).toMatchObject({ x: 0, y: -1, pip: 6 });
    expect(ends.find((e) => e.end === 1)).toMatchObject({ x: 0, y: 1, pip: 3 });
  });

  it("south opens with a double: horizontal (parallel to the player)", () => {
    const { tiles, ends } = layoutLine([placed(0, 0, [5, 5], 0, 5, 5, true)]);
    expect(Math.abs(tiles[0].angle % 180)).toBe(0);
    expect(ends.find((e) => e.end === 0)).toMatchObject({ x: 0, y: -0.5 });
    expect(ends.find((e) => e.end === 1)).toMatchObject({ x: 0, y: 0.5 });
  });

  it("east opens with a non-double: horizontal, high number towards west (left)", () => {
    const { tiles, ends } = layoutLine([placed(0, 1, [4, 1], 0, 1, 4, true)]);
    expect(tiles[0].angle).toBe(180);
    expect(ends.find((e) => e.end === 0)).toMatchObject({ x: -1, y: 0, pip: 4 });
  });

  it("west opens with a double: vertical", () => {
    const { tiles } = layoutLine([placed(0, 3, [2, 2], 0, 2, 2, true)]);
    expect(Math.abs(tiles[0].angle)).toBe(90);
  });
});

describe("growing the arms", () => {
  it("places a non-double along the arm with the matching pip inside", () => {
    const { tiles } = layoutLine([
      placed(0, 0, [6, 3], 0, 3, 6, true),
      placed(1, 1, [6, 2], 0, 6, 2),
    ]);
    const t = tiles[1];
    expect(t.cy).toBe(-2); // centred one tile above the opening tile
    expect(t.left).toBe(6);
    expect(t.right).toBe(2);
  });

  it("lays doubles crosswise and only advances by one unit", () => {
    const { tiles, ends } = layoutLine([
      placed(0, 0, [6, 3], 0, 3, 6, true),
      placed(1, 1, [6, 6], 0, 6, 6),
    ]);
    expect(tiles[1].cy).toBe(-1.5);
    expect(Math.abs(tiles[1].angle % 180)).toBe(0);
    expect(ends.find((e) => e.end === 0)).toMatchObject({ x: 0, y: -2, pip: 6 });
  });

  it("turns counter-clockwise at the edge of the table and stays inside", () => {
    const moves: PlacedTile[] = [placed(0, 0, [6, 3], 0, 3, 6, true)];
    // keep adding 6-x tiles on end 0 (upwards) until the arm must turn
    let pip = 6;
    for (let i = 1; i <= 8; i++) {
      const outer = i % 6;
      moves.push(placed(i, i % 4, [Math.max(pip, outer), Math.min(pip, outer)], 0, pip, outer));
      pip = outer;
    }
    const table = { w: 24, h: 10 };
    const { tiles } = layoutLine(moves, { table });
    const turned = tiles.find((t) => t.turned);
    expect(turned).toBeDefined();
    // after turning from "up", counter-clockwise means heading left: x decreases
    const after = tiles.filter((t) => t.index > turned!.index);
    expect(after.every((t) => t.cx < turned!.cx)).toBe(true);
    for (const t of tiles) {
      const b = tileBounds(t);
      expect(b.minY).toBeGreaterThanOrEqual(-table.h / 2);
      expect(b.maxY).toBeLessThanOrEqual(table.h / 2);
    }
  });

  it("honours forced turns and suppressed turns", () => {
    const moves = [placed(0, 0, [6, 3], 0, 3, 6, true), placed(1, 1, [6, 2], 0, 6, 2)];
    const forcedLayout = layoutLine(moves, { forced_turns: [1] });
    expect(forcedLayout.tiles[1].turned).toBe(true);
    expect(forcedLayout.tiles[1].angle).toBe(180); // up -> left
    const straight = layoutLine(moves, { table: { w: 24, h: 3 }, no_turns: [1] });
    expect(straight.tiles[1].turned).toBe(false);
  });
});

/** A long synthetic hand: alternating ends, a double every fifth tile. Legality is irrelevant. */
function longHand(count: number): PlacedTile[] {
  const out = [placed(0, 0, [6, 3], 0, 3, 6, true)];
  for (let i = 1; i < count; i++) {
    const double = i % 5 === 0;
    const tile: [number, number] = double ? [4, 4] : [5, 2];
    out.push(placed(i, i % 4, tile, (i % 2) as 0 | 1, tile[1], tile[0]));
  }
  return out;
}

describe("thinking callouts", () => {
  it("sit beside the tile on the opening line, never on its ends", () => {
    // south opens vertically at the centre: the callout goes to the right of the tile
    const line = layoutLine([placed(0, 0, [6, 3], 0, 3, 6, true)]);
    const [c] = placeCallouts(line, [0]);
    expect(c.y).toBeCloseTo(0);
    expect(c.x).toBeCloseTo(0.5 + CALLOUT.gap + CALLOUT.r);
    expect(c.ax).toBeCloseTo(0.5); // the leader starts on the tile edge
  });

  it("clear every tile, each other and the edge of the felt in a long hand", () => {
    const line = layoutLine(longHand(22));
    const callouts = placeCallouts(
      line,
      line.tiles.map((t) => t.index),
    );
    expect(callouts).toHaveLength(22);
    for (const c of callouts) {
      for (const t of line.tiles) {
        const b = tileBounds(t);
        const dx = Math.max(b.minX - c.x, 0, c.x - b.maxX);
        const dy = Math.max(b.minY - c.y, 0, c.y - b.maxY);
        expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(CALLOUT.r);
      }
      for (const o of callouts) {
        if (o !== c) expect(Math.hypot(o.x - c.x, o.y - c.y)).toBeGreaterThanOrEqual(2 * CALLOUT.r);
      }
      expect(Math.abs(c.x) + CALLOUT.r).toBeLessThanOrEqual(line.table.w / 2);
      expect(Math.abs(c.y) + CALLOUT.r).toBeLessThanOrEqual(line.table.h / 2);
    }
  });

  it("are only placed for the requested tiles", () => {
    const line = layoutLine(longHand(6));
    expect(placeCallouts(line, [2, 4]).map((c) => c.index)).toEqual([2, 4]);
  });
});
