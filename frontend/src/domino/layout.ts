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
