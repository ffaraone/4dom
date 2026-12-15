/**
 * Plain video export (F4.1–F4.6): the replay rendered offline, frame by frame, and encoded to
 * MP4 (H.264) in the browser with WebCodecs through Mediabunny. Frame k is drawn at exactly
 * k / 30 s, so the video does not depend on how fast the page runs, and it has no audio.
 *
 * Loaded on demand (import()) by the export dialog: Mediabunny and the static renderer stay
 * out of the main bundle.
 */
import type { TFunction } from "i18next";
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from "mediabunny";
import type { Game, LayoutSettings, ReplaySettings } from "../../api/types";
import type { Formatters } from "../../i18n/format";
import { buildTimeline } from "../playback";
import { snapshots } from "../timeline";
import type { Visibility } from "../visibility";
import { VIDEO_BITRATE } from "./capabilities";
import { type Ctx2D, createCompositor, loadFonts } from "./compose";
import type { CoverArt } from "./cover";
import { FPS, type VideoOptions, frameSpecAt, planVideo } from "./plan";

export interface ExportArgs {
  game: Game;
  layout: LayoutSettings;
  /** the hands the video shows face up (the saved setting) */
  visibility: Visibility;
  replay: ReplaySettings;
  options: VideoOptions;
  t: TFunction;
  fmt: Formatters;
  /** the cover in place of the title card (F4.15); the caller owns its bitmaps */
  cover?: CoverArt | null;
}

function setup(a: ExportArgs) {
  const timeline = buildTimeline(a.game.moves, a.replay);
  const snaps = snapshots(a.game);
  const plan = planVideo(timeline, a.game.moves.length, a.options);
  const compositor = createCompositor({ ...a, snaps, plan });
  const spec = (time: number) =>
    frameSpecAt(plan, timeline, a.game, snaps, a.visibility, a.options, time);
  return { plan, compositor, spec };
}

/** Draw one frame (`time` seconds into the video) on `canvas`, for a preview. */
export async function drawStill(
  canvas: HTMLCanvasElement,
  a: ExportArgs,
  time: number,
): Promise<void> {
  await loadFonts();
  const { compositor, spec } = setup(a);
  try {
    canvas.width = compositor.size.w;
    canvas.height = compositor.size.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const s = spec(time);
    await compositor.prepare(s);
    compositor.draw(ctx, s);
  } finally {
    compositor.dispose();
  }
}

/**
 * Render and encode the whole video. `onProgress` gets 0..1; aborting `signal` stops the
 * export and rejects with an `AbortError`.
 */
export async function exportVideo(
  a: ExportArgs,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  await loadFonts();
  const { plan, compositor, spec } = setup(a);
  const { w, h } = compositor.size;
  const canvas: HTMLCanvasElement | OffscreenCanvas =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(w, h)
      : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = canvas.getContext("2d") as Ctx2D | null;
  if (!ctx) throw new Error("no canvas context");

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const source = new CanvasSource(canvas, {
    codec: "avc",
    bitrate: VIDEO_BITRATE,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(source, { frameRate: FPS });

  const coverEnd = plan.title > 0 ? Math.round(plan.title * FPS) : -1;
  try {
    await output.start();
    for (let k = 0; k < plan.frames; k++) {
      if (signal.aborted) throw new DOMException("export cancelled", "AbortError");
      const s = spec(k / FPS);
      await compositor.prepare(s);
      compositor.draw(ctx, s);
      // waits for the encoder when it is behind (back pressure). A key frame where the cover
      // ends: changing the cover later re-encodes the cover only (F4.18)
      await source.add(k / FPS, 1 / FPS, k === coverEnd ? { keyFrame: true } : undefined);
      if (k % 15 === 0) onProgress(k / plan.frames);
    }
    await output.finalize();
    onProgress(1);
    const buffer = output.target.buffer;
    if (!buffer) throw new Error("the video is empty");
    return new Blob([buffer], { type: "video/mp4" });
  } catch (e) {
    if (output.state !== "finalized" && output.state !== "canceled")
      await output.cancel().catch(() => undefined);
    throw e;
  } finally {
    compositor.dispose();
  }
}
