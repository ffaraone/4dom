/**
 * Geometry of the line of play.
 *
 * Units: the short side of a tile is 1, the long side is 2. The table is a rectangle centred on
 * the origin; x grows to the right, y grows downwards (SVG convention). Seats sit at the four
 * edges: 0 south (bottom), 1 east (right), 2 north (top), 3 west (left).
 *
 * Rules implemented here (international domino for pairs):
 *  - opening double: parallel to the player who opens (crosswise to the line of play);
 *  - opening non-double: perpendicular to the player, highest number towards the partner;
 *  - the two arms grow away from the opening tile; end 0 towards the partner, end 1 towards
 *    the opener; doubles are always laid crosswise;
 *  - when an arm reaches the edge of the table it turns counter-clockwise, as seen from above.
 */
import type { LayoutSettings, PlacedTile } from "../api/types";

export interface Vec {
  x: number;
  y: number;
}

export interface TileGeometry {
  index: number;
  seat: number;
  /** centre of the tile in table units */
  cx: number;
  cy: number;
  /** rotation in degrees; 0 means the long axis is horizontal, `left` half on the left */
  angle: number;
  left: number;
  right: number;
  isDouble: boolean;
  isFirst: boolean;
  end: 0 | 1;
  /** true when this tile is the one that bends the arm */
  turned: boolean;
}

export interface EndGeometry {
  end: 0 | 1;
  pip: number;
  /** where the next tile attaches */
  x: number;
  y: number;
  dir: Vec;
}

export interface LineLayout {
  tiles: TileGeometry[];
  ends: EndGeometry[];
  table: { w: number; h: number };
}

export const DEFAULT_TABLE = { w: 24, h: 14 };
/** Space kept free between the chain and the rim of the table, in units. */
const RIM_MARGIN = 0.75;
/** Each turn moves the next turning point this much further inwards (spiral). */
const LANE_STEP = 1.5;

/** Direction from a seat towards its partner, i.e. the direction end 0 grows. */
export function towardsPartner(seat: number): Vec {
  switch (seat % 4) {
    case 0:
      return { x: 0, y: -1 }; // south -> north
    case 1:
      return { x: -1, y: 0 }; // east -> west
    case 2:
      return { x: 0, y: 1 }; // north -> south
    default:
      return { x: 1, y: 0 }; // west -> east
  }
}

export const rotateCCW = (d: Vec): Vec => ({ x: d.y, y: -d.x });
export const rotateCW = (d: Vec): Vec => ({ x: -d.y, y: d.x });
export const angleOf = (d: Vec): number => {
  const a = Math.round((Math.atan2(d.y + 0, d.x + 0) * 180) / Math.PI);
  return ((a % 360) + 360) % 360 === 180 ? 180 : a === -0 ? 0 : a;
};
const add = (a: Vec, b: Vec, k = 1): Vec => ({ x: a.x + b.x * k, y: a.y + b.y * k });

interface Arm {
  end: 0 | 1;
  pos: Vec;
  dir: Vec;
  pip: number;
  turns: number;
}

/** Distance from `pos` to the table limit along `dir`, after the rim margin and spiral inset. */
function roomAhead(pos: Vec, dir: Vec, table: { w: number; h: number }, turns: number): number {
  const inset = RIM_MARGIN + turns * LANE_STEP;
  const halfW = table.w / 2 - inset;
  const halfH = table.h / 2 - inset;
  if (dir.x > 0) return halfW - pos.x;
  if (dir.x < 0) return halfW + pos.x;
  if (dir.y > 0) return halfH - pos.y;
  return halfH + pos.y;
}

function turnArm(arm: Arm): void {
  const newDir = rotateCCW(arm.dir);
  // shift the axis so the turning tile sits beside the end of the previous one
  arm.pos = add(add(arm.pos, arm.dir, 0.5), newDir, -0.5);
  arm.dir = newDir;
  arm.turns += 1;
}

export function layoutLine(placed: PlacedTile[], settings: LayoutSettings = {}): LineLayout {
  const table = settings.table ?? DEFAULT_TABLE;
  const autoTurns = settings.auto_turns ?? true;
  const forced = new Set(settings.forced_turns ?? []);
  const noTurn = new Set(settings.no_turns ?? []);
  const tiles: TileGeometry[] = [];
  if (placed.length === 0) return { tiles, ends: [], table };

  const first = placed[0];
  const dir0 = towardsPartner(first.seat);
  const arms: Record<0 | 1, Arm> = {
    0: { end: 0, pos: { x: 0, y: 0 }, dir: dir0, pip: first.outer, turns: 0 },
    1: { end: 1, pos: { x: 0, y: 0 }, dir: { x: -dir0.x, y: -dir0.y }, pip: first.inner, turns: 0 },
  };

  if (first.is_double) {
    // parallel to the opener: crosswise to the line of play
    tiles.push({
      index: first.index,
      seat: first.seat,
      cx: 0,
      cy: 0,
      angle: angleOf(rotateCCW(dir0)),
      left: first.tile[0],
      right: first.tile[1],
      isDouble: true,
      isFirst: true,
      end: 0,
      turned: false,
    });
    arms[0].pos = add({ x: 0, y: 0 }, dir0, 0.5);
    arms[1].pos = add({ x: 0, y: 0 }, dir0, -0.5);
  } else {
    // perpendicular to the opener, highest number (outer) towards the partner
    tiles.push({
      index: first.index,
      seat: first.seat,
      cx: 0,
      cy: 0,
      angle: angleOf(dir0),
      left: first.inner,
      right: first.outer,
      isDouble: false,
      isFirst: true,
      end: 0,
      turned: false,
    });
    arms[0].pos = add({ x: 0, y: 0 }, dir0, 1);
    arms[1].pos = add({ x: 0, y: 0 }, dir0, -1);
  }

  for (const p of placed.slice(1)) {
    const arm = arms[p.end];
    const length = p.is_double ? 1 : 2;
    let turned = false;
    if (forced.has(p.index)) {
      turnArm(arm);
      turned = true;
    } else if (autoTurns && !noTurn.has(p.index)) {
      // a non-double needs its own length plus room for the next tile to attach sensibly
      const needed = length + 0.5;
      if (roomAhead(arm.pos, arm.dir, table, arm.turns) < needed) {
        turnArm(arm);
        turned = true;
      }
    }

    if (p.is_double) {
      const c = add(arm.pos, arm.dir, 0.5);
      tiles.push({
        index: p.index,
        seat: p.seat,
        cx: c.x,
        cy: c.y,
        angle: angleOf(rotateCCW(arm.dir)),
        left: p.tile[0],
        right: p.tile[1],
        isDouble: true,
        isFirst: false,
        end: p.end,
        turned,
      });
      arm.pos = add(arm.pos, arm.dir, 1);
    } else {
      const c = add(arm.pos, arm.dir, 1);
      tiles.push({
        index: p.index,
        seat: p.seat,
        cx: c.x,
        cy: c.y,
        angle: angleOf(arm.dir),
        left: p.inner,
        right: p.outer,
        isDouble: false,
        isFirst: false,
        end: p.end,
        turned,
      });
      arm.pos = add(arm.pos, arm.dir, 2);
    }
    arm.pip = p.outer;
  }

  const ends: EndGeometry[] = ([0, 1] as const).map((e) => ({
    end: e,
    pip: arms[e].pip,
    x: arms[e].pos.x,
    y: arms[e].pos.y,
    dir: arms[e].dir,
  }));
  return { tiles, ends, table };
}

/** Axis-aligned bounding box of a tile, used by tests and by the auto-fit. */
export function tileBounds(t: TileGeometry): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const horizontal = Math.abs(((t.angle % 180) + 180) % 180) < 1;
  const hw = horizontal ? 1 : 0.5;
  const hh = horizontal ? 0.5 : 1;
  return { minX: t.cx - hw, maxX: t.cx + hw, minY: t.cy - hh, maxY: t.cy + hh };
}

/** Size of a callout bubble (e.g. the thinking level) and its distance from the tile, in units. */
export const CALLOUT = { r: 0.3, gap: 0.3 };

export interface Callout {
  index: number;
  /** centre of the bubble */
  x: number;
  y: number;
  /** where the leader touches the tile edge */
  ax: number;
  ay: number;
}

const vecOf = (angle: number): Vec => {
  const a = (angle * Math.PI) / 180;
  return { x: Math.round(Math.cos(a)), y: Math.round(Math.sin(a)) };
};
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;

/** Distance from a point to an axis-aligned box (0 inside). */
function distToBox(p: Vec, b: { minX: number; maxX: number; minY: number; maxY: number }): number {
  const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX);
  const dy = Math.max(b.minY - p.y, 0, p.y - b.maxY);
  return Math.hypot(dx, dy);
}

/**
 * Places a callout bubble outside each of the given tiles, linked to it by a short leader.
 *
 * Bubbles go beside the tile, never on the ends where the line of play continues. The side
 * facing away from the centre of the table is tried first (on the opening line: right, then
 * down), then the other side, each also slid along the tile. The first spot that clears every
 * tile, every bubble already placed and the edge of the felt wins; when none does, the spot
 * with the fewest collisions is used.
 */
export function placeCallouts(line: LineLayout, indices: number[]): Callout[] {
  const { r, gap } = CALLOUT;
  const clearance = 0.08;
  const halfW = line.table.w / 2 - r - 0.1;
  const halfH = line.table.h / 2 - r - 0.1;
  const boxes = line.tiles.map(tileBounds);
  const wanted = new Set(indices);
  const placed: Callout[] = [];

  for (const t of line.tiles) {
    if (!wanted.has(t.index)) continue;
    const c = { x: t.cx, y: t.cy };
    // direction of the line of play through this tile; doubles lie across it
    const d = t.isDouble ? rotateCW(vecOf(t.angle)) : vecOf(t.angle);
    const extN = t.isDouble ? 1 : 0.5; // half extent beside the tile
    const extD = t.isDouble ? 0.5 : 1; // half extent along the line
    const sides = [rotateCW(d), rotateCCW(d)].sort((a, b) => {
      const out = dot(b, c) - dot(a, c);
      return Math.abs(out) > 1e-6 ? out : b.x + b.y - (a.x + a.y);
    });

    let best: { callout: Callout; hits: number } | null = null;
    for (const n of sides) {
      for (const s of [0, 0.5, -0.5, 1, -1]) {
        const p = add(add(c, n, extN + gap + r), d, s);
        const along = Math.max(-extD + 0.2, Math.min(extD - 0.2, s));
        const a = add(add(c, n, extN), d, along);
        let hits = 0;
        if (Math.abs(p.x) > halfW || Math.abs(p.y) > halfH) hits++;
        for (const b of boxes) if (distToBox(p, b) < r + clearance) hits++;
        for (const o of placed) if (Math.hypot(o.x - p.x, o.y - p.y) < 2 * r + clearance) hits++;
        if (!best || hits < best.hits) {
          best = { callout: { index: t.index, x: p.x, y: p.y, ax: a.x, ay: a.y }, hits };
        }
        if (hits === 0) break;
      }
      if (best?.hits === 0) break;
    }
    if (best) placed.push(best.callout);
  }
  return placed;
}
