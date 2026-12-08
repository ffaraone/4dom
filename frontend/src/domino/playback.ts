/**
 * Replay timing (F3): the moves, the durations and the speed make a list of segments on a
 * clock in seconds. Each move has a *think* segment (the pause, from its thinking level) and
 * a *move* segment (the tile travels to its place, or the pass is shown). `frameAt(t)` says
 * what to draw at time `t`, so playing, pausing, stepping and (in F4) rendering a video all
 * come down to choosing `t`.
 */
import type { MoveRecord, ReplaySettings, Speed, Thinking } from "../api/types";
import { SPEEDS, THINKING_LEVELS } from "../api/types";

export const DEFAULT_DURATIONS: Record<Thinking, number> = { N: 1, S: 2, M: 4, L: 8 };
export const DEFAULT_MOVE_TIME = 0.6;
export const MAX_DURATION = 30;
export const MOVE_TIME_RANGE = [0.2, 3] as const;

export const DEFAULT_REPLAY: ReplaySettings = {
  durations: { ...DEFAULT_DURATIONS },
  uniform: false,
  move_time: DEFAULT_MOVE_TIME,
  speed: 1,
};

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const num = (x: unknown, fallback: number) =>
  typeof x === "number" && Number.isFinite(x) ? x : fallback;

/** The saved settings with the defaults filled in and every value in range. */
export function replaySettings(saved: Partial<ReplaySettings> | null | undefined): ReplaySettings {
  const s = saved ?? {};
  const durations = Object.fromEntries(
    THINKING_LEVELS.map((lvl) => [
      lvl,
      clamp(num(s.durations?.[lvl], DEFAULT_DURATIONS[lvl]), 0, MAX_DURATION),
    ]),
  ) as Record<Thinking, number>;
  return {
    durations,
    uniform: s.uniform === true,
    move_time: clamp(num(s.move_time, DEFAULT_MOVE_TIME), ...MOVE_TIME_RANGE),
    speed: (SPEEDS as readonly number[]).includes(s.speed as number) ? (s.speed as Speed) : 1,
  };
}

export interface Segment {
  /** index of the move (0-based); the table shows position `move` before it */
  move: number;
  phase: "think" | "move";
  /** seconds on the replay clock */
  start: number;
  end: number;
  /** the thinking level recorded for the move (shown even with uniform pace) */
  level: Thinking;
}

/** Two segments per move, think then move, back to back from t = 0. */
export function buildTimeline(moves: MoveRecord[], s: ReplaySettings): Segment[] {
  const out: Segment[] = [];
  let t = 0;
  moves.forEach((m, move) => {
    const level = m.thinking ?? "N";
    const think = (s.uniform ? s.durations.N : s.durations[level]) / s.speed;
    out.push({ move, phase: "think", start: t, end: t + think, level });
    t += think;
    const fly = s.move_time / s.speed;
    out.push({ move, phase: "move", start: t, end: t + fly, level });
    t += fly;
  });
  return out;
}

export const totalTime = (tl: Segment[]) => (tl.length ? tl[tl.length - 1].end : 0);
export const moveCount = (tl: Segment[]) => tl.length / 2;

export interface Frame {
  /** moves already on the table: 0..N */
  position: number;
  /** index in the timeline of the running segment; -1 at the end */
  index: number;
  segment: Segment | null;
  /** 0..1 through the segment */
  progress: number;
}

/** What to draw at time `t`. Segments are half open: [start, end). */
export function frameAt(tl: Segment[], t: number): Frame {
  // first segment that ends after t (zero-length segments are skipped)
  let lo = 0;
  let hi = tl.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tl[mid].end > t) hi = mid;
    else lo = mid + 1;
  }
  if (lo >= tl.length) return { position: moveCount(tl), index: -1, segment: null, progress: 0 };
  const seg = tl[lo];
  const len = seg.end - seg.start;
  return {
    position: seg.move,
    index: lo,
    segment: seg,
    progress: len > 0 ? clamp((t - seg.start) / len, 0, 1) : 0,
  };
}

/** The time at which the table shows `position` and the next player starts thinking. */
export function timeOf(tl: Segment[], position: number): number {
  const n = moveCount(tl);
  if (position <= 0) return 0;
  if (position >= n) return totalTime(tl);
  return tl[2 * position].start;
}

/**
 * The time in `next` that matches `t` in `prev`: same segment, same fraction of it. Used when
 * the speed or the durations change during playback.
 */
export function retime(prev: Segment[], next: Segment[], t: number): number {
  const f = frameAt(prev, t);
  if (!f.segment) return totalTime(next);
  const seg = next[f.index];
  if (!seg) return totalTime(next);
  return seg.start + f.progress * (seg.end - seg.start);
}

/** `?move=` → a position, clamped to 0..n; 0 when missing or not a number. */
export function parsePosition(value: string | null, n: number): number {
  if (value === null || !/^\d+$/.test(value.trim())) return 0;
  return clamp(Number(value), 0, n);
}
