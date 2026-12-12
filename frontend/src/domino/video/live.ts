/**
 * What a commentary (F4.7–F4.12) shows, as plain data. A plain export asks "what is on screen
 * at video time t" (`frameSpecAt`); a commentary asks "what is on screen now", from the replay
 * clock the commentator drives with every playback control. Both go through `tableSpec`, so
 * the same replay time gives the same frame.
 *
 * `LiveSession` adds what only a recording has: the title card after *Record*, the end card
 * after *Stop*, the pause mark, the range of positions shown, and the limits.
 */
import type { Game, GameState, PipCorner, PipShape, PipSize } from "../../api/types";
import { type Segment, timeOf } from "../playback";
import { ALL_VISIBLE, type Visibility } from "../visibility";
import {
  END_SECONDS,
  FADE_SECONDS,
  type FrameSpec,
  TITLE_SECONDS,
  type VideoOptions,
  baseKey,
  tableSpec,
} from "./plan";

/** F4.12: a recording stops at 10 minutes, end card included, */
export const MAX_SECONDS = 600;
/** or at 300 MB, whichever comes first (the server's limit may be lower) */
export const MAX_BYTES = 300 * 1024 * 1024;
/** room kept for the end card and the file's index when the size limit nears */
const SIZE_MARGIN = 4 * 1024 * 1024;
/** a jump (step, scrubber, start, end, reveal) cross-fades over this long */
export const JUMP_FADE_MS = 150;

export interface LiveOptions extends Pick<VideoOptions, "captions" | "countdown"> {
  titleCard: boolean;
  endCard: boolean;
  /** the pause mark while the replay is paused */
  pauseMark: boolean;
}

/** What the commentator has done to the replay. */
export interface LiveState {
  /** the replay clock, in seconds */
  clock: number;
  paused: boolean;
  /** every hand face up for now (F2.5) */
  reveal: boolean;
}

export interface LiveScene {
  timeline: Segment[];
  game: Game;
  snaps: (GameState | null)[];
  /** the saved hand visibility */
  visibility: Visibility;
  options: LiveOptions;
}

/** The frame the replay shows now. Captions may name any move already made. */
export function liveFrameSpec(scene: LiveScene, state: LiveState): FrameSpec {
  const { timeline, game, snaps, visibility, options } = scene;
  const vis = state.reveal ? ALL_VISIBLE : visibility;
  const spec = tableSpec(timeline, game, snaps, vis, options, state.clock, 0);
  if (vis.some((v, i) => v !== visibility[i])) spec.base = { ...spec.base, faceUp: [...vis] };
  if (state.paused && options.pauseMark) spec.paused = true;
  return spec;
}

/**
 * The frames worth preparing ahead, nearest first: the positions around `position`, each at
 * rest (the next player thinking) and with its tile in flight.
 */
export function neighbourSpecs(scene: LiveScene, position: number, state: LiveState): FrameSpec[] {
  const { timeline } = scene;
  const n = timeline.length / 2;
  const out: FrameSpec[] = [];
  const seen = new Set<string>();
  const add = (clock: number) => {
    const spec = liveFrameSpec(scene, { ...state, clock });
    const key = baseKey(spec.base);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(spec);
  };
  for (const q of [position, position + 1, position - 1, position + 2]) {
    if (q < 0 || q > n) continue;
    add(timeOf(timeline, q));
    const move = timeline[2 * q + 1];
    if (move) add((move.start + move.end) / 2);
  }
  return out;
}

export type Phase = "setup" | "title" | "live" | "end" | "done";
export type StopReason = "time" | "size";

/**
 * One recording, on the media clock (`now` in milliseconds, from performance.now()). The
 * replay clock is not used for time: it stops, jumps and changes speed.
 */
export class LiveSession {
  private startedAt: number | null = null;
  private stoppedAt: number | null = null;
  private low = Infinity;
  private high = -Infinity;
  private last = 0;
  /** what the cards say: read by the compositor, updated at Stop */
  readonly plan: { from: number; to: number };

  private readonly scene: LiveScene;

  constructor(scene: LiveScene) {
    this.scene = { ...scene };
    this.plan = { from: 0, to: scene.game.moves.length };
  }

  /** A new timeline (the speed changed) or new choices (before Record). */
  update(patch: Partial<LiveScene>) {
    Object.assign(this.scene, patch);
  }

  private get o() {
    return this.scene.options;
  }

  start(now: number) {
    this.startedAt = now;
    this.stoppedAt = null;
    this.low = Infinity;
    this.high = -Infinity;
    this.plan.from = 0;
    this.plan.to = this.scene.game.moves.length;
  }

  /** Back to the set up, for another take. */
  reset() {
    this.startedAt = this.stoppedAt = null;
    this.plan.from = 0;
    this.plan.to = this.scene.game.moves.length;
  }

  /** The frames worth preparing ahead of `position` (see `neighbourSpecs`). */
  neighbours(position: number, state: LiveState): FrameSpec[] {
    return neighbourSpecs(this.scene, position, state);
  }

  /** Stop: the end card follows (when it is on), then `phase` is "done". */
  stop(now: number) {
    if (this.startedAt === null || this.stoppedAt !== null) return;
    this.stoppedAt = now;
    if (this.low > this.high) this.low = this.high = this.last;
    this.plan.from = this.low;
    this.plan.to = this.last;
  }

  /** seconds since Record */
  elapsed(now: number): number {
    return this.startedAt === null ? 0 : Math.max(0, (now - this.startedAt) / 1000);
  }

  phase(now: number): Phase {
    if (this.startedAt === null) return "setup";
    if (this.stoppedAt !== null) {
      const end = this.o.endCard ? END_SECONDS : 0;
      return (now - this.stoppedAt) / 1000 < end ? "end" : "done";
    }
    return this.o.titleCard && this.elapsed(now) < TITLE_SECONDS ? "title" : "live";
  }

  /** The lowest and highest positions shown since Record: the video's range. */
  get range(): [number, number] {
    return this.low <= this.high ? [this.low, this.high] : [this.last, this.last];
  }

  /** The frame to draw at `now`. While recording, it also counts the positions shown. */
  frame(now: number, state: LiveState): FrameSpec {
    const phase = this.phase(now);
    if (phase === "end" || phase === "done") {
      // the table stays as it was at Stop, under the end card
      const spec = liveFrameSpec(this.scene, state);
      const into = (now - this.stoppedAt!) / 1000;
      return { ...spec, card: { kind: "end", opacity: Math.min(1, into / FADE_SECONDS) } };
    }
    const spec = liveFrameSpec(this.scene, state);
    if (phase === "title") {
      const left = TITLE_SECONDS - this.elapsed(now);
      spec.card = { kind: "title", opacity: Math.min(1, left / FADE_SECONDS) };
    }
    if (phase !== "setup" && (!spec.card || spec.card.opacity < 1)) {
      this.low = Math.min(this.low, spec.position);
      this.high = Math.max(this.high, spec.position);
    }
    this.last = spec.position;
    return spec;
  }

  /**
   * Whether to stop on its own now: at 10 minutes (the end card included) or when the file
   * nears `byteLimit`.
   */
  limit(now: number, bytes: number, byteLimit: number): StopReason | null {
    if (this.startedAt === null || this.stoppedAt !== null) return null;
    const end = this.o.endCard ? END_SECONDS : 0;
    if (this.elapsed(now) + end >= MAX_SECONDS) return "time";
    if (bytes + SIZE_MARGIN >= byteLimit) return "size";
    return null;
  }
}

/** The opacity of the previous frame `ms` after a jump: 1 → 0 over JUMP_FADE_MS. */
export const jumpFade = (ms: number) => Math.max(0, Math.min(1, 1 - ms / JUMP_FADE_MS));

// --- the camera picture (F4.9) ---------------------------------------------------------

export const PIP_SIZES: Record<PipSize, number> = { s: 0.18, m: 0.25, l: 0.33 };
export const PIP_MARGIN = 40;
/** a rectangle shows the camera at 4:3, cropped to fill */
export const PIP_ASPECT = 4 / 3;

export interface PipRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The PIP's place in a frame of `w`×`h`: a share of the height, in a corner. */
export function pipRect(
  frame: { w: number; h: number },
  shape: PipShape,
  size: PipSize,
  corner: PipCorner,
): PipRect {
  const h = Math.round(frame.h * PIP_SIZES[size]);
  const w = shape === "circle" ? h : Math.round(h * PIP_ASPECT);
  const x = corner[1] === "l" ? PIP_MARGIN : frame.w - PIP_MARGIN - w;
  const y = corner[0] === "t" ? PIP_MARGIN : frame.h - PIP_MARGIN - h;
  return { x, y, w, h };
}

/** The corner nearest to a point of the frame: where a dragged PIP snaps to. */
export function nearestCorner(frame: { w: number; h: number }, x: number, y: number): PipCorner {
  const v = y < frame.h / 2 ? "t" : "b";
  const h = x < frame.w / 2 ? "l" : "r";
  return `${v}${h}` as PipCorner;
}

export const inRect = (r: PipRect, x: number, y: number) =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** The part of a `sw`×`sh` source that fills a `w`×`h` box (cover, centred). */
export function coverCrop(sw: number, sh: number, w: number, h: number) {
  const scale = Math.max(w / sw, h / sh);
  const cw = w / scale;
  const ch = h / scale;
  return { sx: (sw - cw) / 2, sy: (sh - ch) / 2, sw: cw, sh: ch };
}
