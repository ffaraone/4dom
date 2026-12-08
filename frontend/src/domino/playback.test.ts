import { describe, expect, it } from "vitest";
import type { MoveRecord, ReplaySettings, Thinking } from "../api/types";
import { SPEEDS } from "../api/types";
import {
  DEFAULT_REPLAY,
  buildTimeline,
  frameAt,
  parsePosition,
  replaySettings,
  retime,
  timeOf,
  totalTime,
} from "./playback";

const move = (thinking: Thinking, tile: MoveRecord["tile"] = [6, 6]): MoveRecord => ({
  seat: 0,
  tile,
  end: 0,
  thinking,
});
const MOVES = [move("N"), move("L"), move("S", null), move("M")];
const at = (speed: ReplaySettings["speed"], extra: Partial<ReplaySettings> = {}) => ({
  ...DEFAULT_REPLAY,
  ...extra,
  speed,
});
/** the pause before move i, rounded to the millisecond (segments are summed floats) */
const pauseBefore = (tl: ReturnType<typeof buildTimeline>, i: number) =>
  Math.round((tl[2 * i].end - tl[2 * i].start) * 1000) / 1000;

describe("buildTimeline", () => {
  it("waits 8 s before an L move at 1x and 4 s at 2x", () => {
    expect(pauseBefore(buildTimeline(MOVES, at(1)), 1)).toBe(8);
    expect(pauseBefore(buildTimeline(MOVES, at(2)), 1)).toBe(4);
  });

  it("uses the default durations per level", () => {
    const tl = buildTimeline(MOVES, at(1));
    expect([0, 1, 2, 3].map((i) => pauseBefore(tl, i))).toEqual([1, 8, 2, 4]);
  });

  it("divides every segment by the speed", () => {
    for (const speed of SPEEDS) {
      const tl = buildTimeline(MOVES, at(speed));
      expect(totalTime(tl)).toBeCloseTo((1 + 8 + 2 + 4 + 4 * 0.6) / speed);
    }
  });

  it("waits the N time before every move with uniform pace, keeping the levels", () => {
    const tl = buildTimeline(MOVES, at(1, { uniform: true }));
    expect([0, 1, 2, 3].map((i) => pauseBefore(tl, i))).toEqual([1, 1, 1, 1]);
    expect(tl.filter((s) => s.phase === "think").map((s) => s.level)).toEqual(["N", "L", "S", "M"]);
  });

  it("uses the move time for the move segments", () => {
    const tl = buildTimeline(MOVES, at(2, { move_time: 1.5 }));
    for (const s of tl.filter((x) => x.phase === "move")) expect(s.end - s.start).toBeCloseTo(0.75);
  });

  it("treats a move with no thinking level as N, and is empty with no moves", () => {
    const tl = buildTimeline([{ seat: 0, tile: [1, 1], end: 0 }], at(1));
    expect(pauseBefore(tl, 0)).toBe(1);
    expect(buildTimeline([], at(1))).toEqual([]);
  });
});

describe("frameAt and timeOf", () => {
  const tl = buildTimeline(MOVES, at(1));
  it("starts at position 0, with the opener thinking", () => {
    const f = frameAt(tl, 0);
    expect(f).toMatchObject({ position: 0, index: 0, progress: 0 });
    expect(f.segment?.phase).toBe("think");
  });

  it("is in the move segment once the pause is over", () => {
    const f = frameAt(tl, 1.3);
    expect(f.position).toBe(0);
    expect(f.segment?.phase).toBe("move");
    expect(f.progress).toBeCloseTo(0.5);
  });

  it("goes to the next position at the end of a move segment", () => {
    expect(frameAt(tl, 1.6)).toMatchObject({ position: 1, index: 2 });
  });

  it("is at the last position, with no segment, at the end", () => {
    expect(frameAt(tl, totalTime(tl))).toMatchObject({ position: 4, segment: null, index: -1 });
    expect(frameAt(tl, 999).position).toBe(4);
    expect(frameAt([], 0)).toMatchObject({ position: 0, segment: null });
  });

  it("maps every position to its start, and back", () => {
    for (let p = 0; p <= 4; p++) expect(frameAt(tl, timeOf(tl, p)).position).toBe(p);
    expect(timeOf(tl, -1)).toBe(0);
    expect(timeOf(tl, 9)).toBe(totalTime(tl));
  });

  it("never puts a time before the start of its position", () => {
    for (let t = 0; t <= totalTime(tl); t += 0.05)
      expect(timeOf(tl, frameAt(tl, t).position)).toBeLessThanOrEqual(t + 1e-9);
  });

  it("skips a zero-length pause", () => {
    const zero = buildTimeline(MOVES, at(1, { durations: { N: 0, S: 2, M: 4, L: 8 } }));
    expect(frameAt(zero, 0).segment?.phase).toBe("move");
  });
});

describe("retime", () => {
  it("keeps the segment and the fraction of it when the speed changes", () => {
    const slow = buildTimeline(MOVES, at(1));
    const fast = buildTimeline(MOVES, at(4));
    const t = slow[2].start + 6; // 6 s into the 8 s pause
    const u = retime(slow, fast, t);
    expect(frameAt(fast, u)).toMatchObject({ index: 2 });
    expect(frameAt(fast, u).progress).toBeCloseTo(0.75);
    expect(retime(slow, fast, totalTime(slow))).toBe(totalTime(fast));
  });
});

describe("replaySettings", () => {
  it("fills in the defaults", () => {
    expect(replaySettings(null)).toEqual(DEFAULT_REPLAY);
    expect(replaySettings({ speed: 2 })).toEqual({ ...DEFAULT_REPLAY, speed: 2 });
  });
  it("brings values back in range", () => {
    const s = replaySettings({
      durations: { N: -1, S: 99, M: Number.NaN, L: 3 },
      move_time: 10,
      speed: 3 as never,
    });
    expect(s.durations).toEqual({ N: 0, S: 30, M: 4, L: 3 });
    expect(s.move_time).toBe(3);
    expect(s.speed).toBe(1);
  });
});

describe("parsePosition", () => {
  it("reads ?move= and clamps it", () => {
    expect(parsePosition("12", 28)).toBe(12);
    expect(parsePosition("40", 28)).toBe(28);
    expect(parsePosition(null, 28)).toBe(0);
    expect(parsePosition("abc", 28)).toBe(0);
    expect(parsePosition("-3", 28)).toBe(0);
    expect(parsePosition("0", 28)).toBe(0);
  });
});
