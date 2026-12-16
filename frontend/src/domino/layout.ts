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
 *    the opener;
 *  - doubles are always laid crosswise, so they are perpendicular to their neighbours: a
 *    double never bends the line, and neither does the tile placed right after it;
 *  - an arm bends only counter-clockwise (seen from above), before it would leave the table or
 *    run into another part of the line, so the line spirals inwards;
 *  - no tile ever leaves the table: a tile goes straight while the arm keeps room for the next
 *    ones, otherwise it bends. When a double later finds no room (it cannot bend), the bend
 *    moves back to an earlier tile of that arm (a small search). If the line still cannot
 *    fit, every tile is drawn smaller.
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
  /** size of the tile relative to a table unit (1 unless the line had to shrink to fit) */
  scale: number;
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
  /** size of the tiles relative to a table unit, see TileGeometry.scale */
  scale: number;
}

export const DEFAULT_TABLE = { w: 24, h: 14 };
/** Space kept free between the chain and the rim of the table, in (tile) units. */
const RIM_MARGIN = 0.6;
/** The rim margin used when the line does not fit otherwise. */
const THIN_MARGIN = 0.1;
/** [keep room for the next moves, rim margin] of each layout pass at one tile size */
const PASSES: [boolean, number][] = [
  [true, RIM_MARGIN],
  [false, RIM_MARGIN],
  [true, THIN_MARGIN],
  [false, THIN_MARGIN],
];
/** Minimum free space between two tiles that are not neighbours in the line. */
const LANE_GAP = 0.3;
/** How many non-double tiles ahead the layout makes sure an arm can still go. */
const LOOKAHEAD = 2;
/** A tile with room for this many non-doubles straight ahead does not try to bend. */
const OPEN_AHEAD = 6;
/** Shrink factor applied to the tiles on each attempt when the line does not fit. */
const SHRINK = 0.92;
const MIN_SCALE = 0.2;
/** Most tiles the layout search may try at one size before drawing the tiles smaller. */
const SEARCH_BUDGET = 20000;
const EPS = 1e-6;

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

interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Box of a tile centred on `c` whose long axis follows `axis`. */
function boxOf(c: Vec, axis: Vec, long = 2): Box {
  const hx = axis.x !== 0 ? long / 2 : 0.5;
  const hy = axis.y !== 0 ? long / 2 : 0.5;
  return { minX: c.x - hx, maxX: c.x + hx, minY: c.y - hy, maxY: c.y + hy };
}

/** The state of one arm: where and in which direction the next tile attaches. */
interface Arm {
  pos: Vec;
  dir: Vec;
  /** id (position in `boxes`) of the tile at the end of the arm: the next tile may touch it */
  last: number;
  /** the tile at the end of the arm is a double: the next one must go straight */
  lastDouble: boolean;
}

interface Placement {
  box: Box;
  centre: Vec;
  /** long axis of the tile */
  axis: Vec;
  next: Arm;
  turned: boolean;
  /** room a double may need later in a new lane: must stay on the table (bends only) */
  lane?: Box;
}

type Kind = "double" | "single";
type Option = "straight" | "turn";

/** Where a tile of the given kind would go on `arm`, straight on or bending CCW. */
function place(arm: Arm, kind: Kind, option: Option, id: number): Placement | null {
  if (kind === "double") {
    if (option === "turn") return null; // a double never bends the line
    const centre = add(arm.pos, arm.dir, 0.5);
    const axis = rotateCCW(arm.dir); // crosswise
    return {
      box: boxOf(centre, axis),
      centre,
      axis,
      next: { pos: add(arm.pos, arm.dir, 1), dir: arm.dir, last: id, lastDouble: true },
      turned: false,
    };
  }
  if (option === "straight") {
    const centre = add(arm.pos, arm.dir, 1);
    return {
      box: boxOf(centre, arm.dir),
      centre,
      axis: arm.dir,
      next: { pos: add(arm.pos, arm.dir, 2), dir: arm.dir, last: id, lastDouble: false },
      turned: false,
    };
  }
  if (arm.lastDouble) return null; // would lie parallel to the double
  const dir = rotateCCW(arm.dir);
  // the inner half sits right after the end of the previous tile, the tile runs along `dir`
  const start = add(add(arm.pos, arm.dir, 0.5), dir, -0.5);
  const centre = add(start, dir, 1);
  return {
    box: boxOf(centre, dir),
    centre,
    axis: dir,
    next: { pos: add(start, dir, 2), dir, last: id, lastDouble: false },
    turned: true,
    // a double in this lane lies across it and sticks out half a unit on each side
    lane: boxOf(centre, arm.dir),
  };
}

class Board {
  readonly boxes: Box[] = [];

  constructor(
    readonly halfW: number,
    readonly halfH: number,
  ) {}

  inside(box: Box): boolean {
    return (
      box.minX >= -this.halfW - EPS &&
      box.maxX <= this.halfW + EPS &&
      box.minY >= -this.halfH - EPS &&
      box.maxY <= this.halfH + EPS
    );
  }

  /** Inside the table and clear of every tile but `neighbour` (which it touches). */
  fits(box: Box, neighbour: number, extra: Box[] = []): boolean {
    if (!this.inside(box)) return false;
    const all = extra.length ? [...this.boxes, ...extra] : this.boxes;
    for (let i = 0; i < all.length; i++) {
      if (i === neighbour) continue;
      const o = all[i];
      if (
        box.minX < o.maxX + LANE_GAP - EPS &&
        box.maxX > o.minX - LANE_GAP + EPS &&
        box.minY < o.maxY + LANE_GAP - EPS &&
        box.maxY > o.minY - LANE_GAP + EPS
      )
        return false;
    }
    return true;
  }

  allows(p: Placement, neighbour: number, extra: Box[] = []): boolean {
    return this.fits(p.box, neighbour, extra) && (!p.lane || this.inside(p.lane));
  }

  /** True when the arm can take `depth` more non-double tiles, straight on or bending. */
  canContinue(arm: Arm, depth: number, extra: Box[]): boolean {
    if (depth === 0) return true;
    const id = this.boxes.length + extra.length;
    return (["straight", "turn"] as Option[]).some((option) => {
      const p = place(arm, "single", option, id);
      return (
        !!p &&
        this.allows(p, arm.last, extra) &&
        this.canContinue(p.next, depth - 1, [...extra, p.box])
      );
    });
  }
}

/** Why a search failed: no layout exists this way, or the work budget ran out. */
type Failure = "stuck" | "budget";

interface Search {
  board: Board;
  placed: PlacedTile[];
  settings: LayoutSettings;
  /** keep room after each tile for the next ones (first pass) or only fit what is there */
  strict: boolean;
  budget: number;
  chosen: Placement[];
}

/** A straight run of `count` non-doubles fits from `arm`: the arm is in open space. */
function openAhead(board: Board, arm: Arm, count: number): boolean {
  let cur = arm;
  const boxes: Box[] = [];
  for (let i = 0; i < count; i++) {
    const p = place(cur, "single", "straight", board.boxes.length + boxes.length)!;
    if (!board.fits(p.box, cur.last, boxes)) return false;
    boxes.push(p.box);
    cur = p.next;
  }
  return true;
}

/**
 * Depth-first search over the tiles from `i`: each tile goes straight or, near an obstacle,
 * bends. Straight comes first, so a bend moves back only when a later tile (a double, which
 * cannot bend) finds no room. Returns null on success, with the choices in `st.chosen`.
 */
function search(st: Search, i: number, arms: Record<0 | 1, Arm>): Failure | null {
  const { board, placed, settings } = st;
  if (i === placed.length) {
    if (!st.strict) return null;
    // leave room for the next moves on both ends
    for (const e of [0, 1] as const) if (!board.canContinue(arms[e], LOOKAHEAD, [])) return "stuck";
    return null;
  }
  const p = placed[i];
  const arm = arms[p.end];
  const kind: Kind = p.is_double ? "double" : "single";
  const id = board.boxes.length;

  let options: Option[];
  if (settings.forced_turns?.includes(p.index)) options = ["turn", "straight"];
  else if (settings.no_turns?.includes(p.index)) options = ["straight"];
  // in open space a tile just goes straight; bends are only tried near an obstacle
  else if (openAhead(board, arm, OPEN_AHEAD)) options = ["straight"];
  else options = ["straight", "turn"];

  for (const option of options) {
    const c = place(arm, kind, option, id);
    if (!c || !board.fits(c.box, arm.last)) continue;
    // keeping room for a double in a new lane is a preference, like the look-ahead
    if (st.strict && c.lane && !board.inside(c.lane)) continue;
    if (st.strict && !board.canContinue(c.next, LOOKAHEAD, [c.box])) continue;
    if (--st.budget < 0) return "budget";
    board.boxes.push(c.box);
    st.chosen.push(c);
    const failure = search(st, i + 1, { ...arms, [p.end]: c.next });
    if (failure === null) return null;
    board.boxes.pop();
    st.chosen.pop();
    if (failure === "budget") return failure;
  }
  return "stuck";
}

/** The open pip of an end after all of `placed`. */
function endPip(placed: PlacedTile[], end: 0 | 1): number {
  for (let i = placed.length - 1; i > 0; i--) if (placed[i].end === end) return placed[i].outer;
  return end === 0 ? placed[0].outer : placed[0].inner;
}

/** Lays out the whole line at the given tile scale; null when it does not fit. */
function attempt(
  placed: PlacedTile[],
  table: { w: number; h: number },
  scale: number,
  settings: LayoutSettings,
  strict: boolean,
  margin: number,
): { tiles: TileGeometry[]; arms: Record<0 | 1, Arm> } | null {
  const board = new Board(table.w / 2 / scale - margin, table.h / 2 / scale - margin);
  const first = placed[0];
  const dir0 = towardsPartner(first.seat);
  const back = { x: -dir0.x, y: -dir0.y };
  const firstAxis = first.is_double ? rotateCCW(dir0) : dir0;
  const firstBox = boxOf({ x: 0, y: 0 }, firstAxis);
  if (!board.fits(firstBox, -1)) return null;
  board.boxes.push(firstBox);
  const half = first.is_double ? 0.5 : 1;
  const arms: Record<0 | 1, Arm> = {
    0: { pos: add({ x: 0, y: 0 }, dir0, half), dir: dir0, last: 0, lastDouble: first.is_double },
    1: { pos: add({ x: 0, y: 0 }, back, half), dir: back, last: 0, lastDouble: first.is_double },
  };

  const st: Search = {
    board,
    placed,
    settings,
    strict,
    budget: SEARCH_BUDGET,
    chosen: [],
  };
  if (search(st, 1, arms) !== null) return null;

  const tiles: TileGeometry[] = [
    {
      index: first.index,
      seat: first.seat,
      cx: 0,
      cy: 0,
      angle: angleOf(firstAxis),
      // a double is drawn across; a non-double has its highest number (outer) towards end 0
      left: first.is_double ? first.tile[0] : first.inner,
      right: first.is_double ? first.tile[1] : first.outer,
      isDouble: first.is_double,
      isFirst: true,
      end: 0,
      turned: false,
      scale,
    },
  ];
  const finalArms = { ...arms };
  st.chosen.forEach((c, k) => {
    const p = placed[k + 1];
    finalArms[p.end] = c.next;
    tiles.push({
      index: p.index,
      seat: p.seat,
      cx: c.centre.x,
      cy: c.centre.y,
      angle: angleOf(c.axis),
      left: p.is_double ? p.tile[0] : p.inner,
      right: p.is_double ? p.tile[1] : p.outer,
      isDouble: p.is_double,
      isFirst: false,
      end: p.end,
      turned: c.turned,
      scale,
    });
  });
  return { tiles, arms: finalArms };
}

/**
 * A game's layout as the game page draws it: the table always has its default size, the
 * hands are always drawn and the line always bends by itself, whatever older versions saved.
 */
export function displayLayout(layout: LayoutSettings): LayoutSettings {
  if (
    layout.table === undefined &&
    layout.show_hands === undefined &&
    layout.auto_turns === undefined
  )
    return layout;
  const { table: _table, show_hands: _hands, auto_turns: _turns, ...rest } = layout;
  return rest;
}

export function layoutLine(placed: PlacedTile[], settings: LayoutSettings = {}): LineLayout {
  const table = settings.table ?? DEFAULT_TABLE;
  if (placed.length === 0) return { tiles: [], ends: [], table, scale: 1 };

  // largest tiles first; at each size, try to keep room for the next moves and a margin
  // along the rim, then give those up one at a time
  let scale = 1;
  let result: ReturnType<typeof attempt> = null;
  for (; scale >= MIN_SCALE; scale *= SHRINK) {
    for (const [strict, margin] of PASSES) {
      result = attempt(placed, table, scale, settings, strict, margin);
      if (result) break;
    }
    if (result) break;
  }
  if (!result) {
    // cannot happen for a real hand (at most 28 tiles); keep the renderer alive anyway
    scale = MIN_SCALE;
    result = attempt(placed, table, scale, { table }, false, 0);
    if (!result) return { tiles: [], ends: [], table, scale };
  }

  const { arms } = result;
  const tiles = result.tiles.map((t) => ({ ...t, cx: t.cx * scale, cy: t.cy * scale }));
  const ends: EndGeometry[] = ([0, 1] as const).map((e) => ({
    end: e,
    pip: endPip(placed, e),
    x: arms[e].pos.x * scale,
    y: arms[e].pos.y * scale,
    dir: arms[e].dir,
  }));
  return { tiles, ends, table, scale };
}

/** Axis-aligned bounding box of a tile, used by tests and by the auto-fit. */
export function tileBounds(t: TileGeometry): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const horizontal = Math.abs(((t.angle % 180) + 180) % 180) < 1;
  const k = t.scale ?? 1;
  const hw = (horizontal ? 1 : 0.5) * k;
  const hh = (horizontal ? 0.5 : 1) * k;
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
export interface CalloutOptions {
  /**
   * callouts already on the table (the thinking marks): kept clear of, and a tile that has one
   * gets its new callout on the other side
   */
  opposite?: Callout[];
  /** try the side facing the centre of the table first (default: the side facing away) */
  inward?: boolean;
}

/**
 * A callout bubble beside each tile in `indices`, outside the line, clear of the tiles and of
 * each other, with a leader to the tile's edge.
 */
export function placeCallouts(
  line: LineLayout,
  indices: number[],
  options: CalloutOptions = {},
): Callout[] {
  const { r, gap } = CALLOUT;
  const others = options.opposite ?? [];
  const otherOf = new Map(others.map((o) => [o.index, o]));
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
    const k = t.scale ?? 1;
    const extN = (t.isDouble ? 1 : 0.5) * k; // half extent beside the tile
    const extD = (t.isDouble ? 0.5 : 1) * k; // half extent along the line
    let sides = [rotateCW(d), rotateCCW(d)].sort((a, b) => {
      const out = dot(b, c) - dot(a, c);
      return Math.abs(out) > 1e-6 ? out : b.x + b.y - (a.x + a.y);
    });
    if (options.inward) sides.reverse();
    // the tile already has a callout: the new one goes on the other side
    const other = otherOf.get(t.index);
    if (other) sides = sides.filter((n) => dot(n, { x: other.x - c.x, y: other.y - c.y }) < 0);

    let best: { callout: Callout; hits: number } | null = null;
    for (const n of sides) {
      for (const s of [0, 0.5, -0.5, 1, -1]) {
        const p = add(add(c, n, extN + gap + r), d, s * k);
        const along = Math.max(-extD + 0.2 * k, Math.min(extD - 0.2 * k, s * k));
        const a = add(add(c, n, extN), d, along);
        let hits = 0;
        if (Math.abs(p.x) > halfW || Math.abs(p.y) > halfH) hits++;
        for (const b of boxes) if (distToBox(p, b) < r + clearance) hits++;
        for (const o of [...others, ...placed])
          if (Math.hypot(o.x - p.x, o.y - p.y) < 2 * r + clearance) hits++;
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

const layoutCache = new WeakMap<PlacedTile[], WeakMap<LayoutSettings, LineLayout>>();

/**
 * `layoutLine`, remembered per `placed` array and settings object. The replay keeps one
 * `placed` array per position, so stepping back and forth, and laying out the next position
 * ahead of time, cost one layout per position.
 */
export function cachedLayoutLine(placed: PlacedTile[], settings: LayoutSettings): LineLayout {
  if (placed.length === 0) return layoutLine(placed, settings);
  let bySettings = layoutCache.get(placed);
  if (!bySettings) layoutCache.set(placed, (bySettings = new WeakMap()));
  let line = bySettings.get(settings);
  if (!line) bySettings.set(settings, (line = layoutLine(placed, settings)));
  return line;
}
