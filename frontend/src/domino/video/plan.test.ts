import { describe, expect, it } from "vitest";
import type { Game, GameState } from "../../api/types";
import fixture from "../replay-fixture.json";
import { DEFAULT_REPLAY, buildTimeline, timeOf } from "../playback";
import { flightSlot, snapshots } from "../timeline";
import { ALL_VISIBLE, type Visibility, preset } from "../visibility";
import {
  END_SECONDS,
  FPS,
  HOLD_SECONDS,
  TITLE_SECONDS,
  type VideoOptions,
  baseKey,
  clampRange,
  frameSpecAt,
  planVideo,
} from "./plan";

const game = (fixture as unknown as { games: { game: Game }[] }).games[0].game;
const n = game.moves.length;
const snaps = snapshots(game);
const replay = { ...DEFAULT_REPLAY, speed: 2 as const };
const timeline = buildTimeline(game.moves, replay);

const OPTS: VideoOptions = {
  orientation: "landscape",
  range: [0, n],
  titleCard: true,
  endCard: true,
  captions: true,
  countdown: true,
};

const setup = (opts: Partial<VideoOptions> = {}, visibility: Visibility = ALL_VISIBLE) => {
  const o = { ...OPTS, ...opts };
  const plan = planVideo(timeline, n, o);
  const at = (time: number) => frameSpecAt(plan, timeline, game, snaps, visibility, o, time);
  return { plan, at };
};

describe("planVideo", () => {
  it("adds the cards and the hold to the replay's own length", () => {
    const { plan } = setup();
    const body = timeOf(timeline, n) - timeOf(timeline, 0);
    expect(plan.body).toBeCloseTo(body);
    expect(plan.duration).toBeCloseTo(TITLE_SECONDS + body + HOLD_SECONDS + END_SECONDS);
    expect(plan.frames).toBe(Math.round(plan.duration * FPS));
  });

  it("keeps only the chosen moves", () => {
    const { plan } = setup({ range: [5, 12], titleCard: false, endCard: false });
    expect(plan.from).toBe(5);
    expect(plan.to).toBe(12);
    expect(plan.body).toBeCloseTo(timeOf(timeline, 12) - timeOf(timeline, 5));
    expect(plan.duration).toBeCloseTo(plan.body + HOLD_SECONDS);
  });

  it("clamps and orders the range", () => {
    expect(clampRange([12, 5], n)).toEqual([5, 12]);
    expect(clampRange([-3, 99], n)).toEqual([0, n]);
    expect(clampRange([4, 4], n)).toEqual([4, 4]);
  });

  it("follows the replay speed", () => {
    const slow = planVideo(buildTimeline(game.moves, { ...DEFAULT_REPLAY, speed: 1 }), n, OPTS);
    const { plan } = setup();
    expect(slow.body).toBeCloseTo(plan.body * 2);
  });
});

describe("frameSpecAt", () => {
  it("opens on the title card, then fades into the first position", () => {
    const { at } = setup();
    expect(at(0).card).toEqual({ kind: "title", opacity: 1 });
    expect(at(0).base).toEqual({ position: 0, kind: "rest" });
    const fading = at(TITLE_SECONDS - 0.25).card!;
    expect(fading.kind).toBe("title");
    expect(fading.opacity).toBeCloseTo(0.5);
    const first = at(TITLE_SECONDS);
    expect(first.card).toBeUndefined();
    // the opener is thinking before the first tile
    expect(first.base).toEqual({ position: 0, kind: "think", seat: game.moves[0].seat });
    expect(first.thinking?.seat).toBe(game.moves[0].seat);
    expect(first.caption).toBeUndefined();
  });

  it("starts the body at the range's first position", () => {
    const { at } = setup({ range: [5, 12], titleCard: false });
    const first = at(0);
    expect(first.position).toBe(5);
    expect(first.base.position).toBe(5);
    // the caption names the last move shown, never one before the range
    expect(first.caption).toBeUndefined();
  });

  it("holds the last position, then shows the end card", () => {
    const { plan, at } = setup({ range: [0, 12] });
    const hold = at(plan.title + plan.body + 0.1);
    expect(hold.card).toBeUndefined();
    expect(hold.base).toEqual({ position: 12, kind: "rest" });
    expect(hold.caption).toBe(11);
    const end = at(plan.duration - 1 / FPS);
    expect(end.card).toEqual({ kind: "end", opacity: 1 });
  });

  it("flies a tile over the table after the move, without that tile", () => {
    const { plan, at } = setup({ titleCard: false });
    // move 1 is a tile; its move segment starts after its think segment
    const seg = timeline[3];
    expect(seg.phase).toBe("move");
    const spec = at(seg.start - plan.t0 + (seg.end - seg.start) / 2);
    const m = game.moves[1];
    expect(spec.base).toEqual({ position: 2, kind: "move", seat: m.seat, hidden: 1 });
    expect(spec.flight?.index).toBe(1);
    expect(spec.flight?.progress).toBeCloseTo(0.5);
    expect(spec.position).toBe(2);
    // the caption appears with the move, not while the player thinks
    expect(spec.caption).toBe(1);
    expect(at(timeline[2].start - plan.t0 + 0.01).caption).toBe(0);
  });

  it("starts a hidden hand's flight from the middle slot", () => {
    const hidden = preset("seat", 0); // only south face up
    const { plan, at } = setup({ titleCard: false }, hidden);
    const i = game.moves.findIndex((m, k) => k > 0 && m.tile && m.seat !== 0);
    const seg = timeline[2 * i + 1];
    const spec = at(seg.start - plan.t0 + 0.01);
    const hand = (snaps[i] as GameState).hands[game.moves[i].seat];
    expect(spec.flight).toMatchObject(flightSlot(hand, game.moves[i].tile!, false));
    expect(spec.flight?.slot).toBe(Math.floor((hand.length - 1) / 2));
  });

  it("shows a pass with its bubble", () => {
    const { plan, at } = setup({ titleCard: false });
    const i = game.moves.findIndex((m) => m.tile === null);
    const seg = timeline[2 * i + 1];
    const spec = at(seg.start - plan.t0 + 0.01);
    expect(spec.base).toEqual({ position: i + 1, kind: "pass", seat: game.moves[i].seat });
    expect(spec.flight).toBeUndefined();
  });

  it("leaves out the countdown and captions when they are off", () => {
    const { plan, at } = setup({ titleCard: false, captions: false, countdown: false });
    for (let time = 0; time < plan.duration; time += 0.5) {
      const spec = at(time);
      expect(spec.thinking).toBeUndefined();
      expect(spec.caption).toBeUndefined();
    }
  });

  it("counts the pause down", () => {
    const { at } = setup({ titleCard: false });
    const seg = timeline[2];
    const len = seg.end - seg.start;
    const spec = at(seg.start + len / 4);
    expect(spec.thinking?.level).toBe(game.moves[1].thinking);
    expect(spec.thinking?.left).toBeCloseTo((len * 3) / 4);
    expect(spec.thinking?.fraction).toBeCloseTo(0.75);
  });

  it("needs only a few table pictures: one per segment", () => {
    const { plan, at } = setup();
    const keys = new Set<string>();
    for (let k = 0; k < plan.frames; k++) keys.add(baseKey(at(k / FPS).base));
    expect(keys.size).toBeLessThanOrEqual(2 * n + 2);
  });
});
