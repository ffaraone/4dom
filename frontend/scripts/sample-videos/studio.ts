/**
 * Dev only: the frames of the sample commented videos, drawn by the app's own compositor (the
 * table, the info strip, the cover and the end card), with an animated commentator in the
 * camera picture: a DiceBear "Personas" avatar that moves its mouth with the voice and
 * blinks. backend/scripts/make_sample_media.py drives this page with Playwright, adds the
 * voice and encodes the MP4 with ffmpeg.
 *
 * Served by the Vite dev server at /scripts/sample-videos/index.html.
 */
import "@fontsource-variable/inter";
import { createAvatar } from "@dicebear/core";
import * as personas from "@dicebear/personas";
import i18next from "i18next";
import type { Game } from "../../src/api/types";
import { DEFAULT_REPLAY, buildTimeline, timeOf, totalTime } from "../../src/domino/playback";
import { snapshots } from "../../src/domino/timeline";
import { ALL_VISIBLE } from "../../src/domino/visibility";
import { createCompositor, drawPip, loadFonts } from "../../src/domino/video/compose";
import { type CoverArt, loadCoverArt } from "../../src/domino/video/cover";
import { liveFrameSpec, pipRect, type LiveScene } from "../../src/domino/video/live";
import {
  END_SECONDS,
  FADE_SECONDS,
  FPS,
  type FrameSpec,
  TITLE_SECONDS,
} from "../../src/domino/video/plan";
import { formatters } from "../../src/i18n/format";
import "../../src/i18n";

type Options = Record<string, unknown>;

interface Job {
  game: Game;
  lang: "en" | "es-ES";
  /** a commentary clip: spoken while the replay is paused after `at` moves */
  clips: { at: number; seconds: number }[];
  commentator: { name: string; seed: string; options: Options };
  cover_background: string;
  speed: 1 | 1.5 | 2;
}

/** What the replay does for a while: plays from one clock to another, or stays paused. */
type Step =
  | { kind: "cover"; seconds: number }
  | { kind: "play"; from: number; to: number; seconds: number }
  | { kind: "pause"; clock: number; seconds: number }
  | { kind: "end"; clock: number; hold: number; seconds: number };

/** silence before and after a clip, inside its pause */
const LEAD = 0.35;
const TAIL = 0.6;
const HOLD = 1;
const MOUTHS = ["smile", "surprise", "bigSmile"] as const;

const w = window as unknown as Record<string, unknown>;
const out = (o: unknown) =>
  ((document.getElementById("out") as HTMLElement).textContent = JSON.stringify(o, null, 1));

function avatarUri(seed: string, options: Options, extra: Options = {}) {
  return createAvatar(personas, { seed, ...options, ...extra }).toDataUri();
}

async function image(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** The avatar as a PNG data URL, `size` pixels square (an SVG makes no ImageBitmap). */
async function avatarPng(seed: string, options: Options, size = 512): Promise<string> {
  const img = await image(avatarUri(seed, options));
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  canvas.getContext("2d")!.drawImage(img, 0, 0, size, size);
  return canvas.toDataURL("image/png");
}

/** A profile photo: the avatar as a PNG (base64), `size` pixels square. */
w.__avatar = async (seed: string, options: Options, size = 512): Promise<string> =>
  (await avatarPng(seed, options, size)).split(",")[1];

let render: ((k: number) => Promise<string>) | null = null;

/** Set up a video; resolves to its frame count and when each clip starts (seconds). */
w.__load = async (job: Job) => {
  await i18next.changeLanguage(job.lang);
  await loadFonts();
  const { game } = job;
  const n = game.moves.length;
  const timeline = buildTimeline(game.moves, { ...DEFAULT_REPLAY, speed: job.speed });
  const snaps = snapshots(game);
  const options = {
    captions: false,
    countdown: true,
    titleCard: false,
    endCard: true,
    pauseMark: true,
  };
  const scene: LiveScene = { timeline, game, snaps, visibility: ALL_VISIBLE, options };

  // the replay, cut at every clip
  const steps: Step[] = [{ kind: "cover", seconds: TITLE_SECONDS }];
  const starts: number[] = [];
  let clock = 0;
  let time = TITLE_SECONDS;
  for (const clip of [...job.clips].sort((a, b) => a.at - b.at)) {
    const at = timeOf(timeline, Math.min(n, clip.at));
    if (at > clock) {
      steps.push({ kind: "play", from: clock, to: at, seconds: at - clock });
      time += at - clock;
      clock = at;
    }
    const seconds = LEAD + clip.seconds + TAIL;
    steps.push({ kind: "pause", clock, seconds });
    starts.push(time + LEAD);
    time += seconds;
  }
  const last = totalTime(timeline);
  if (last > clock) {
    steps.push({ kind: "play", from: clock, to: last, seconds: last - clock });
    time += last - clock;
  }
  steps.push({ kind: "end", clock: last, hold: HOLD, seconds: HOLD + END_SECONDS });
  time += HOLD + END_SECONDS;
  const frames = Math.round(time * FPS);

  const cover: CoverArt | null = await loadCoverArt(
    { kind: "generated", background: job.cover_background },
    {
      name: job.commentator.name,
      avatar_url: await avatarPng(job.commentator.seed, job.commentator.options),
    },
  );
  const compositor = createCompositor({
    game,
    layout: game.layout,
    snaps,
    visibility: ALL_VISIBLE,
    options: { orientation: "landscape" },
    plan: { from: 0, to: n },
    t: i18next.t,
    fmt: formatters(job.lang),
    cacheSize: 12,
    cover,
  });
  const { w: W, h: H } = compositor.size;
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d")!;

  // the commentator: every mouth, eyes open and closed
  const faces = new Map<string, HTMLImageElement>();
  for (const mouth of MOUTHS)
    for (const eyes of ["open", "sleep"])
      faces.set(
        `${mouth}:${eyes}`,
        await image(
          avatarUri(job.commentator.seed, job.commentator.options, {
            mouth: [mouth],
            eyes: [eyes],
          }),
        ),
      );
  const pip = pipRect({ w: W, h: H }, "circle", "m", "br");
  const face = Object.assign(document.createElement("canvas"), { width: 512, height: 512 });
  const faceCtx = face.getContext("2d")!;
  const background = String((job.commentator.options.backgroundColor as string[])?.[0] ?? "b6e3f4");

  // a blink every 2.5 to 5.5 seconds, the same in every run
  const blinks = new Set<number>();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = Math.round(1.5 * FPS); k < frames; k += Math.round((2.5 + 3 * rnd()) * FPS))
    for (let j = 0; j < 4; j++) blinks.add(k + j);

  function specAt(t: number): FrameSpec {
    let start = 0;
    for (const step of steps) {
      const into = t - start;
      start += step.seconds;
      if (into >= step.seconds && step !== steps[steps.length - 1]) continue;
      if (step.kind === "cover") {
        const spec = liveFrameSpec(scene, { clock: 0, paused: false, reveal: false });
        const left = step.seconds - into;
        return { ...spec, card: { kind: "title", opacity: Math.min(1, left / FADE_SECONDS) } };
      }
      if (step.kind === "play")
        return liveFrameSpec(scene, { clock: step.from + into, paused: false, reveal: false });
      if (step.kind === "pause")
        return liveFrameSpec(scene, { clock: step.clock, paused: true, reveal: false });
      const spec = liveFrameSpec(scene, { clock: step.clock, paused: false, reveal: false });
      const card = Math.max(0, into - step.hold);
      return into < step.hold
        ? spec
        : { ...spec, card: { kind: "end", opacity: Math.min(1, card / FADE_SECONDS) } };
    }
    throw new Error("unreachable");
  }

  let mouth: number[] = [];
  w.__mouth = (levels: number[]) => {
    mouth = levels;
  };
  render = async (k: number) => {
    const spec = specAt(k / FPS);
    await compositor.prepare(spec);
    compositor.draw(ctx, spec);
    // the camera picture, over everything but the cards
    if (!spec.card || spec.card.opacity < 1) {
      const level = mouth[k] ?? 0;
      const img = faces.get(`${MOUTHS[level]}:${blinks.has(k) ? "sleep" : "open"}`)!;
      // a small nod while speaking, a slow breath otherwise
      const dy = level > 0 ? 5 * Math.sin(k / 3.5) : 2 * Math.sin(k / 22);
      faceCtx.fillStyle = `#${background}`;
      faceCtx.fillRect(0, 0, 512, 512);
      faceCtx.drawImage(img, 0, 10 + dy, 512, 512);
      ctx.save();
      ctx.globalAlpha = spec.card ? 1 - spec.card.opacity : 1;
      drawPip(ctx, face, { w: 512, h: 512 }, pip, "circle");
      ctx.restore();
    }
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
  };
  const info = { frames, starts, seconds: time };
  out(info);
  return info;
};

/** Frames `from` .. `from + count - 1`, as JPEG (base64). */
w.__frames = async (from: number, count: number): Promise<string[]> => {
  if (!render) throw new Error("call __load first");
  const frames = [];
  for (let k = from; k < from + count; k++) frames.push(await render(k));
  return frames;
};

w.__ready = true;
out({ ready: true });
