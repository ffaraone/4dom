/**
 * What each frame of a video shows (F4), as plain data: no canvas, no DOM. The replay timeline
 * (playback.ts) already says what is on the table at any time; the plan adds the title card,
 * the move range, the hold on the last position and the end card, and turns a time in the
 * video into a `FrameSpec` that the compositor draws.
 */
import type { Game, GameState, Orientation, Thinking } from "../../api/types";
import { type Segment, frameAt, timeOf } from "../playback";
import { flightSlot } from "../timeline";
import type { Visibility } from "../visibility";

export const FPS = 30;
/** The frame (F4.3): landscape 1920×1080, portrait 1080×1920. */
export const FRAME: Record<Orientation, { w: number; h: number }> = {
  landscape: { w: 1920, h: 1080 },
  portrait: { w: 1080, h: 1920 },
};
export const TITLE_SECONDS = 3;
export const END_SECONDS = 3;
/** the last position stays on screen this long before the end card */
export const HOLD_SECONDS = 1.5;
/** cross-fade between a card and the table */
export const FADE_SECONDS = 0.5;

export interface VideoOptions {
  orientation: Orientation;
  /** positions a..b: the video starts on the table after move a and ends after move b */
  range: [number, number];
  titleCard: boolean;
  endCard: boolean;
  captions: boolean;
  countdown: boolean;
}

export interface VideoPlan {
  from: number;
  to: number;
  /** the part of the replay clock shown: [t0, t1] */
  t0: number;
  t1: number;
  /** lengths of the parts, in seconds */
  title: number;
  body: number;
  hold: number;
  end: number;
  duration: number;
  frames: number;
}

/** The range clamped to 0..N with from <= to. */
export function clampRange(range: [number, number], n: number): [number, number] {
  const a = Math.max(0, Math.min(n, Math.round(range[0])));
  const b = Math.max(0, Math.min(n, Math.round(range[1])));
  return a <= b ? [a, b] : [b, a];
}

export function planVideo(timeline: Segment[], n: number, opts: VideoOptions): VideoPlan {
  const [from, to] = clampRange(opts.range, n);
  const t0 = timeOf(timeline, from);
  const t1 = timeOf(timeline, to);
  const title = opts.titleCard ? TITLE_SECONDS : 0;
  const body = t1 - t0;
  const hold = HOLD_SECONDS;
  const end = opts.endCard ? END_SECONDS : 0;
  const duration = title + body + hold + end;
  return {
    from,
    to,
    t0,
    t1,
    title,
    body,
    hold,
    end,
    duration,
    frames: Math.max(1, Math.round(duration * FPS)),
  };
}

/**
 * The table picture under everything else: the snapshot after `position` moves, with
 * - `think`: the glow on the label of `seat`, who is about to play;
 * - `move`: the table after `seat`'s move, without the tile in flight (`hidden`);
 * - `pass`: the table after `seat`'s pass, with the "pass" bubble;
 * - `rest`: nothing over it.
 */
export interface Base {
  position: number;
  kind: "rest" | "think" | "move" | "pass";
  seat?: number;
  hidden?: number;
  /** the hands face up, when not the video's own visibility (a reveal in a commentary) */
  faceUp?: Visibility;
}

export const baseKey = (b: Base) =>
  `${b.position}:${b.kind}:${b.seat ?? ""}:${b.hidden ?? ""}:${b.faceUp?.map(Number).join("") ?? ""}`;

export interface FrameSpec {
  /** a title or end card over the table, at this opacity (1 = the card alone) */
  card?: { kind: "title" | "end"; opacity: number };
  base: Base;
  /** the tile `index` on its way from slot `slot` of `count` in `seat`'s hand */
  flight?: { index: number; seat: number; slot: number; count: number; progress: number };
  /** moves on the table, for "Move 12 of 28" */
  position: number;
  /** someone is thinking: the countdown */
  thinking?: { seat: number; level: Thinking; left: number; fraction: number };
  /** the move whose description is shown */
  caption?: number;
  /** a commentary whose replay is paused: the pause mark */
  paused?: boolean;
}

/**
 * What the table shows at time `clock` on the replay clock, with no card: the part a plain
 * export and a live commentary share, so both draw the same frame at the same replay time.
 * Captions name only moves from `captionFrom` on; a hidden hand's tile leaves from the middle
 * slot, as on the Replay tab.
 */
export function tableSpec(
  timeline: Segment[],
  game: Game,
  snaps: (GameState | null)[],
  visibility: Visibility,
  opts: Pick<VideoOptions, "captions" | "countdown">,
  clock: number,
  captionFrom = 0,
): FrameSpec {
  const captionOf = (i: number) => (opts.captions && i >= captionFrom && i >= 0 ? i : undefined);
  const f = frameAt(timeline, clock);
  const seg = f.segment;
  if (!seg)
    return {
      base: { position: f.position, kind: "rest" },
      position: f.position,
      caption: captionOf(f.position - 1),
    };
  const m = game.moves[seg.move];
  if (seg.phase === "think") {
    const len = seg.end - seg.start;
    return {
      base: { position: f.position, kind: "think", seat: m.seat },
      position: f.position,
      thinking: opts.countdown
        ? {
            seat: m.seat,
            level: seg.level,
            left: Math.max(0, seg.end - clock),
            fraction: len > 0 ? 1 - f.progress : 0,
          }
        : undefined,
      caption: captionOf(f.position - 1),
    };
  }
  // the move segment: the table after the move, the tile on its way
  if (!m.tile)
    return {
      base: { position: f.position + 1, kind: "pass", seat: m.seat },
      position: f.position + 1,
      caption: captionOf(seg.move),
    };
  const before = snaps[f.position];
  const faceUp = visibility[m.seat] ?? true;
  const { slot, count } = before
    ? flightSlot(before.hands[m.seat], m.tile, faceUp)
    : { slot: 0, count: 1 };
  return {
    base: { position: f.position + 1, kind: "move", seat: m.seat, hidden: seg.move },
    flight: { index: seg.move, seat: m.seat, slot, count, progress: f.progress },
    position: f.position + 1,
    caption: captionOf(seg.move),
  };
}

/**
 * What to draw at `time` seconds into the video. `snaps` are the snapshots 0..N
 * (`timeline.snapshots`); `visibility` is the one the video uses.
 */
export function frameSpecAt(
  plan: VideoPlan,
  timeline: Segment[],
  game: Game,
  snaps: (GameState | null)[],
  visibility: Visibility,
  opts: Pick<VideoOptions, "captions" | "countdown">,
  time: number,
): FrameSpec {
  const tau = time - plan.title;
  let card: FrameSpec["card"];
  if (tau < 0) {
    // the title card, fading into the first position at its end
    const left = -tau;
    card = { kind: "title", opacity: Math.min(1, left / FADE_SECONDS) };
  } else if (tau >= plan.body + plan.hold && plan.end > 0) {
    const into = tau - plan.body - plan.hold;
    card = { kind: "end", opacity: Math.min(1, into / FADE_SECONDS) };
  }

  // the hold, the end card and the title card show positions `to` and `from` at rest
  if (tau >= plan.body || tau < 0) {
    const position = tau < 0 ? plan.from : plan.to;
    const caption =
      opts.captions && tau >= 0 && position - 1 >= plan.from ? position - 1 : undefined;
    return { card, base: { position, kind: "rest" }, position, caption };
  }
  return {
    card,
    ...tableSpec(timeline, game, snaps, visibility, opts, plan.t0 + tau, plan.from),
  };
}
