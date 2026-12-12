import { describe, expect, it } from "vitest";
import type { Game, GameState } from "../../api/types";
import fixture from "../replay-fixture.json";
import { DEFAULT_REPLAY, buildTimeline, timeOf } from "../playback";
import { flightSlot, snapshots } from "../timeline";
import { ALL_VISIBLE, type Visibility, preset } from "../visibility";
import {
  JUMP_FADE_MS,
  type LiveOptions,
  type LiveScene,
  LiveSession,
  MAX_SECONDS,
  PIP_MARGIN,
  jumpFade,
  liveFrameSpec,
  nearestCorner,
  neighbourSpecs,
  pipRect,
} from "./live";
import { END_SECONDS, TITLE_SECONDS, baseKey, frameSpecAt, planVideo } from "./plan";

const game = (fixture as unknown as { games: { game: Game }[] }).games[0].game;
const n = game.moves.length;
const snaps = snapshots(game);
const timeline = buildTimeline(game.moves, { ...DEFAULT_REPLAY, speed: 2 });

const OPTIONS: LiveOptions = {
  captions: true,
  countdown: true,
  titleCard: true,
  endCard: true,
  pauseMark: true,
};

const scene = (visibility: Visibility = ALL_VISIBLE, options = OPTIONS): LiveScene => ({
  timeline,
  game,
  snaps,
  visibility,
  options,
});
const playing = (clock: number) => ({ clock, paused: false, reveal: false });

/** clock times all over the hand: segment starts, middles and ends */
const times = timeline.flatMap((s) => [s.start, (s.start + s.end) / 2, s.end - 0.01]);

describe("liveFrameSpec", () => {
  it("draws what a plain export draws at the same replay time", () => {
    const opts = {
      ...OPTIONS,
      orientation: "landscape" as const,
      range: [0, n] as [number, number],
    };
    const plan = planVideo(timeline, n, { ...opts, titleCard: false, endCard: false });
    for (const visibility of [ALL_VISIBLE, preset("seat", 0)]) {
      for (const clock of times.filter((x) => x < plan.t1)) {
        const exported = frameSpecAt(plan, timeline, game, snaps, visibility, opts, clock);
        expect(liveFrameSpec(scene(visibility), playing(clock))).toEqual(exported);
      }
    }
  });

  it("marks a paused replay, unless the mark is off", () => {
    const paused = { clock: timeOf(timeline, 4), paused: true, reveal: false };
    expect(liveFrameSpec(scene(), paused).paused).toBe(true);
    expect(liveFrameSpec(scene(), playing(paused.clock)).paused).toBeUndefined();
    const off = scene(ALL_VISIBLE, { ...OPTIONS, pauseMark: false });
    expect(liveFrameSpec(off, paused).paused).toBeUndefined();
  });

  it("shows the hidden hands while revealed, as a picture of its own", () => {
    const hidden = scene(preset("seat", 0));
    const clock = timeOf(timeline, 6);
    const plain = liveFrameSpec(hidden, playing(clock));
    const revealed = liveFrameSpec(hidden, { ...playing(clock), reveal: true });
    expect(plain.base.faceUp).toBeUndefined();
    expect(revealed.base.faceUp).toEqual(ALL_VISIBLE);
    expect(baseKey(revealed.base)).not.toBe(baseKey(plain.base));
    // nothing to reveal when every hand is face up already
    expect(liveFrameSpec(scene(), { ...playing(clock), reveal: true }).base.faceUp).toBeUndefined();
  });

  it("starts a hidden hand's flight from the middle slot, also after a step back", () => {
    const hidden = scene(preset("seat", 0));
    const i = game.moves.findIndex((m, k) => k > 4 && m.tile && m.seat !== 0);
    const flying = timeline[2 * i + 1];
    // play on to after the move, step back to before it, play it again
    liveFrameSpec(hidden, playing(timeOf(timeline, i + 3)));
    liveFrameSpec(hidden, playing(timeOf(timeline, i)));
    const spec = liveFrameSpec(hidden, playing(flying.start + 0.01));
    const hand = (snaps[i] as GameState).hands[game.moves[i].seat];
    expect(spec.flight).toMatchObject(flightSlot(hand, game.moves[i].tile!, false));
    expect(spec.flight?.slot).toBe(Math.floor((hand.length - 1) / 2));
  });

  it("never names a tile before it leaves the hand, whatever the jumps", () => {
    const hidden = scene(preset("seat", 0));
    // forward, back, forward again, in no order
    const order = [...times].sort((a, b) => Math.sin(a * 97) - Math.sin(b * 97));
    for (const clock of order) {
      const spec = liveFrameSpec(hidden, { clock, paused: true, reveal: false });
      if (spec.caption !== undefined) expect(spec.caption).toBeLessThan(spec.position);
      if (spec.flight) expect(spec.caption).toBe(spec.flight.index);
    }
  });
});

describe("LiveSession", () => {
  const at = (s: number) => 1000 + s * 1000; // the media clock, ms

  it("records the title card, the replay, then the end card", () => {
    const session = new LiveSession(scene());
    const clock = timeOf(timeline, 5);
    expect(session.phase(at(0))).toBe("setup");
    expect(session.frame(at(0), playing(clock)).card).toBeUndefined();

    session.start(at(0));
    expect(session.phase(at(0))).toBe("title");
    expect(session.frame(at(0.5), playing(clock)).card).toEqual({ kind: "title", opacity: 1 });
    expect(session.frame(at(TITLE_SECONDS - 0.25), playing(clock)).card?.opacity).toBeCloseTo(0.5);
    expect(session.phase(at(TITLE_SECONDS))).toBe("live");
    expect(session.frame(at(TITLE_SECONDS + 1), playing(clock)).card).toBeUndefined();

    session.stop(at(60));
    expect(session.phase(at(60))).toBe("end");
    expect(session.frame(at(60 + 1), playing(clock)).card).toEqual({ kind: "end", opacity: 1 });
    expect(session.phase(at(60 + END_SECONDS))).toBe("done");
  });

  it("goes without cards when they are off", () => {
    const session = new LiveSession(
      scene(ALL_VISIBLE, { ...OPTIONS, titleCard: false, endCard: false }),
    );
    session.start(at(0));
    expect(session.phase(at(0))).toBe("live");
    session.stop(at(10));
    expect(session.phase(at(10))).toBe("done");
  });

  it("keeps the lowest and highest positions shown as the range", () => {
    const session = new LiveSession(scene());
    session.frame(at(0), playing(timeOf(timeline, 1)));
    session.start(at(0));
    // under the title card (fully opaque) the table is not shown yet
    session.frame(at(1), playing(timeOf(timeline, 12)));
    for (const [s, p] of [
      [4, 5],
      [5, 9],
      [6, 2],
      [7, 7],
    ])
      session.frame(at(s), playing(timeOf(timeline, p)));
    session.stop(at(8));
    expect(session.range).toEqual([2, 9]);
    // the end card names the last position shown
    expect(session.plan).toEqual({ from: 2, to: 7 });
  });

  it("stops on its own at 10 minutes, end card included, or near the size limit", () => {
    const session = new LiveSession(scene());
    session.start(at(0));
    const limit = 100 * 1024 * 1024;
    expect(session.limit(at(60), 1024, limit)).toBeNull();
    expect(session.limit(at(MAX_SECONDS - END_SECONDS), 1024, limit)).toBe("time");
    expect(session.limit(at(60), limit - 1024, limit)).toBe("size");
    session.stop(at(61));
    expect(session.limit(at(MAX_SECONDS), limit, limit)).toBeNull();
  });
});

describe("neighbourSpecs", () => {
  it("lists the pictures around a position, nearest first, each once", () => {
    const specs = neighbourSpecs(scene(), 6, playing(timeOf(timeline, 6)));
    const keys = specs.map((s) => baseKey(s.base));
    expect(new Set(keys).size).toBe(keys.length);
    expect(specs[0].base.position).toBe(6);
    expect(specs.some((s) => s.flight?.index === 6)).toBe(true);
    expect(specs.length).toBeLessThanOrEqual(8);
    // the end of the hand has nothing after it
    expect(neighbourSpecs(scene(), n, playing(timeOf(timeline, n))).length).toBeGreaterThan(0);
  });
});

describe("the camera picture", () => {
  const frame = { w: 1920, h: 1080 };

  it("takes a share of the frame's height, in a corner", () => {
    const br = pipRect(frame, "rect", "m", "br");
    expect(br.h).toBe(270);
    expect(br.w).toBe(360);
    expect(br.x + br.w).toBe(frame.w - PIP_MARGIN);
    expect(br.y + br.h).toBe(frame.h - PIP_MARGIN);
    const tl = pipRect(frame, "circle", "l", "tl");
    expect(tl).toEqual({ x: PIP_MARGIN, y: PIP_MARGIN, w: 356, h: 356 });
    expect(pipRect({ w: 1080, h: 1920 }, "rect", "s", "bl").h).toBe(346);
  });

  it("snaps to the nearest corner", () => {
    expect(nearestCorner(frame, 100, 100)).toBe("tl");
    expect(nearestCorner(frame, 1800, 100)).toBe("tr");
    expect(nearestCorner(frame, 100, 1000)).toBe("bl");
    expect(nearestCorner(frame, 1800, 1000)).toBe("br");
  });
});

it("cross-fades a jump", () => {
  expect(jumpFade(0)).toBe(1);
  expect(jumpFade(JUMP_FADE_MS / 2)).toBeCloseTo(0.5);
  expect(jumpFade(JUMP_FADE_MS * 2)).toBe(0);
});
