import { describe, expect, it } from "vitest";
import type { PlacedTile } from "../api/types";
import {
  displayLayout,
  CALLOUT,
  type LineLayout,
  cachedLayoutLine,
  layoutLine,
  placeCallouts,
  rotateCCW,
  tileBounds,
  towardsPartner,
} from "./layout";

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

describe("player callouts", () => {
  it("go on the other side of the tile from its thinking mark", () => {
    const line = layoutLine(longHand(14));
    const all = line.tiles.map((t) => t.index);
    const thinking = placeCallouts(
      line,
      all.filter((i) => i % 3 === 0),
    );
    const players = placeCallouts(line, all, { opposite: thinking, inward: true });
    expect(players).toHaveLength(14);
    for (const th of thinking) {
      const tile = line.tiles.find((t) => t.index === th.index)!;
      const p = players.find((c) => c.index === th.index)!;
      // opposite sides: the two bubbles point away from each other from the tile centre
      const a = { x: th.x - tile.cx, y: th.y - tile.cy };
      const b = { x: p.x - tile.cx, y: p.y - tile.cy };
      expect(a.x * b.x + a.y * b.y).toBeLessThan(0);
    }
    // and never on top of a thinking mark
    for (const p of players)
      for (const th of thinking)
        expect(Math.hypot(p.x - th.x, p.y - th.y)).toBeGreaterThanOrEqual(2 * CALLOUT.r);
  });

  it("face the centre of the table when the tile has no thinking mark", () => {
    const line = layoutLine([placed(0, 0, [6, 3], 0, 3, 6, true)]);
    const [out] = placeCallouts(line, [0]);
    const [inward] = placeCallouts(line, [0], { inward: true });
    expect(inward.x).toBeCloseTo(-out.x);
  });
});

/** Small deterministic PRNG so failures can be replayed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random but legal hand: deal, then every player plays a random legal tile or passes. */
function randomHand(seed: number): PlacedTile[] {
  const rand = rng(seed);
  const all: [number, number][] = [];
  for (let a = 0; a <= 6; a++) for (let b = 0; b <= a; b++) all.push([a, b]);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  const hands = [0, 1, 2, 3].map((s) => all.slice(s * 7, s * 7 + 7));
  let seat = Math.floor(rand() * 4);
  const out: PlacedTile[] = [];
  const first = hands[seat].splice(Math.floor(rand() * 7), 1)[0];
  out.push(placed(0, seat, first, 0, first[1], first[0], true));
  const ends = [first[0], first[1]];
  let passes = 0;
  while (passes < 4 && hands.every((h) => h.length > 0)) {
    seat = (seat + 1) % 4;
    const options: [number, 0 | 1][] = [];
    hands[seat].forEach((t, i) => {
      if (t.includes(ends[0])) options.push([i, 0]);
      if (t.includes(ends[1])) options.push([i, 1]);
    });
    if (!options.length) {
      passes++;
      continue;
    }
    passes = 0;
    const [i, end] = options[Math.floor(rand() * options.length)];
    const tile = hands[seat].splice(i, 1)[0];
    const inner = ends[end];
    const outer = tile[0] === inner ? tile[1] : tile[0];
    out.push(placed(out.length, seat, tile, end, inner, outer));
    ends[end] = outer;
  }
  return out;
}

const vecOfAngle = (angle: number) => {
  const a = (angle * Math.PI) / 180;
  return { x: Math.round(Math.cos(a)), y: Math.round(Math.sin(a)) };
};
const horizontal = (angle: number) => Math.abs(((angle % 180) + 180) % 180) < 1;

/** Checks every invariant of the table and returns a description of the first broken one. */
function brokenInvariant(line: LineLayout, hand: PlacedTile[]): string | null {
  const { w, h } = line.table;
  const byIndex = new Map(line.tiles.map((t) => [t.index, t]));
  if (line.tiles.length !== hand.length) return "some tiles were not laid out";
  for (const t of line.tiles) {
    const b = tileBounds(t);
    if (b.minX < -w / 2 - 1e-9 || b.maxX > w / 2 + 1e-9) return `tile ${t.index} leaves the table`;
    if (b.minY < -h / 2 - 1e-9 || b.maxY > h / 2 + 1e-9) return `tile ${t.index} leaves the table`;
  }
  for (const end of [0, 1] as const) {
    const arm = [byIndex.get(0)!, ...line.tiles.filter((t) => !t.isFirst && t.end === end)];
    for (let i = 1; i < arm.length; i++) {
      const [a, b] = [arm[i - 1], arm[i]];
      if ((a.isDouble || b.isDouble) && horizontal(a.angle) === horizontal(b.angle))
        return `double next to tile ${b.index} is not crosswise`;
    }
    // travel direction of the arm: only ever straight on or a counter-clockwise bend
    let dir = towardsPartner(hand[0].seat);
    if (end === 1) dir = { x: -dir.x, y: -dir.y };
    for (const t of arm.slice(1)) {
      if (t.isDouble) continue;
      const d = vecOfAngle(t.angle);
      const ccw = rotateCCW(dir);
      if (d.x === dir.x && d.y === dir.y) continue;
      if (d.x !== ccw.x || d.y !== ccw.y) return `tile ${t.index} bends clockwise`;
      if (!t.turned) return `tile ${t.index} bends without being marked`;
      dir = d;
    }
  }
  // no two tiles overlap (neighbours only touch)
  const boxes = line.tiles.map(tileBounds);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
      if (ox > 1e-6 && oy > 1e-6)
        return `tiles ${line.tiles[i].index} and ${line.tiles[j].index} overlap`;
    }
  return null;
}

describe("whole hands", () => {
  const tables = [
    { w: 24, h: 14 },
    { w: 12, h: 8 },
    { w: 16, h: 16 },
    { w: 40, h: 30 },
    { w: 20, h: 10 },
  ];

  it("keep every tile on the table, doubles crosswise and bends counter-clockwise", () => {
    for (let seed = 1; seed <= 120; seed++) {
      const hand = randomHand(seed);
      for (const table of tables) {
        // check every intermediate position too, as the user sees them while recording
        for (let n = 1; n <= hand.length; n++) {
          const line = layoutLine(hand.slice(0, n), { table });
          const broken = brokenInvariant(line, hand.slice(0, n));
          expect(broken, `seed ${seed}, table ${table.w}x${table.h}, ${n} tiles`).toBeNull();
        }
      }
    }
  });

  it("uses full-size tiles for most hands on the default table", () => {
    // tiles shrink only when the rules leave no other way: e.g. double, tile, double, tile...
    // on a short arm, where no tile may bend
    let full = 0;
    for (let seed = 1; seed <= 400; seed++) if (layoutLine(randomHand(seed)).scale === 1) full++;
    expect(full).toBeGreaterThanOrEqual(360);
  });

  it("never bends a double or the tile right after it", () => {
    const hand = [
      placed(0, 0, [6, 3], 0, 3, 6, true),
      placed(1, 1, [6, 6], 0, 6, 6),
      placed(2, 2, [6, 1], 0, 6, 1),
    ];
    // a very short table: the line has to bend somewhere, but not on the double or after it
    const line = layoutLine(hand, { table: { w: 24, h: 7 }, forced_turns: [1, 2] });
    expect(line.tiles[1].turned).toBe(false);
    expect(line.tiles[2].turned).toBe(false);
    expect(brokenInvariant(line, hand)).toBeNull();
  });

  it("moves the bend back when a double finds no room", () => {
    // south opens, end 0 grows up; the 6-6 arrives when only one unit is left
    const hand = [
      placed(0, 0, [5, 3], 0, 3, 5, true),
      placed(1, 1, [5, 2], 0, 5, 2),
      placed(2, 2, [6, 2], 0, 2, 6),
      placed(3, 3, [6, 6], 0, 6, 6),
    ];
    const table = { w: 24, h: 14 };
    const line = layoutLine(hand, { table });
    expect(brokenInvariant(line, hand)).toBeNull();
    expect(line.scale).toBe(1);
    expect(line.tiles[3].turned).toBe(false);
  });
});

describe("cachedLayoutLine", () => {
  it("lays out once per placed array and settings, like layoutLine", () => {
    const moves = [placed(0, 0, [6, 3], 0, 3, 6, true), placed(1, 1, [6, 2], 0, 6, 2)];
    const settings = {};
    const first = cachedLayoutLine(moves, settings);
    expect(first).toEqual(layoutLine(moves, settings));
    expect(cachedLayoutLine(moves, settings)).toBe(first);
    // another settings object, or another array with the same tiles, is laid out again
    expect(cachedLayoutLine(moves, { table: { w: 30, h: 14 } })).not.toBe(first);
    expect(cachedLayoutLine([...moves], settings)).not.toBe(first);
  });
});

describe("displayLayout", () => {
  it("drops the settings the page no longer offers", () => {
    const shown = displayLayout({
      table: { w: 30, h: 10 },
      show_hands: false,
      auto_turns: false,
      show_numbers: false,
    });
    expect(shown).toEqual({ show_numbers: false });
    const plain = { show_numbers: true };
    expect(displayLayout(plain)).toBe(plain);
  });
});
