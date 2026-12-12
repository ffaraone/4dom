/**
 * F4 PR 0 spike (throw-away, not linted or type-checked with src/): what can this browser
 * encode, how long does the table take to rasterise, and what do the MP4 files look like?
 * Results go to `window.__spike` (read by spike/run.py) and to the page.
 */
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  CanvasSource,
  Input,
  MediaStreamAudioTrackSource,
  MediaStreamVideoTrackSource,
  Mp4OutputFormat,
  Output,
  canEncodeAudio,
  canEncodeVideo,
  getEncodableAudioCodecs,
  getEncodableVideoCodecs,
} from "mediabunny";
import { renderToStaticMarkup } from "react-dom/server";
import type { Game } from "../src/api/types";
import { DominoTable } from "../src/components/Table";
import fixture from "../src/domino/replay-fixture.json";
import { snapshotAt } from "../src/domino/timeline";
import "../src/i18n";

type Json = Record<string, unknown>;
const results: Json = { ua: navigator.userAgent };
(window as unknown as { __spike: Json }).__spike = results;
const out = document.getElementById("out")!;
const show = () => (out.textContent = JSON.stringify(results, null, 2));
const game = (fixture as unknown as { games: { game: Game }[] }).games[0].game;
const ms = (t0: number) => Math.round((performance.now() - t0) * 10) / 10;
const err = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

// ---------------------------------------------------------------------------------------
async function caps(): Promise<Json> {
  const c: Json = {
    VideoEncoder: typeof VideoEncoder !== "undefined",
    AudioEncoder: typeof AudioEncoder !== "undefined",
    OffscreenCanvas: typeof OffscreenCanvas !== "undefined",
    captureStream: typeof HTMLCanvasElement.prototype.captureStream === "function",
    MediaStreamTrackProcessor: "MediaStreamTrackProcessor" in window,
    wakeLock: "wakeLock" in navigator,
    mediaRecorderMp4:
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.640028,mp4a.40.2"),
  };
  const probe = async (cfg: VideoEncoderConfig) => {
    try {
      return (await VideoEncoder.isConfigSupported(cfg)).supported ?? false;
    } catch (e) {
      return err(e);
    }
  };
  if (c.VideoEncoder) {
    const base = { width: 1920, height: 1080, bitrate: 6e6, framerate: 30, avc: { format: "avc" } };
    c.h264 = {
      high_land: await probe({ codec: "avc1.640028", ...base } as VideoEncoderConfig),
      high_land_hw: await probe({
        codec: "avc1.640028",
        ...base,
        hardwareAcceleration: "prefer-hardware",
      } as VideoEncoderConfig),
      high_land_sw: await probe({
        codec: "avc1.640028",
        ...base,
        hardwareAcceleration: "prefer-software",
      } as VideoEncoderConfig),
      high_portrait: await probe({
        codec: "avc1.640028",
        ...base,
        width: 1080,
        height: 1920,
      } as VideoEncoderConfig),
      main_land: await probe({ codec: "avc1.4d0028", ...base } as VideoEncoderConfig),
      baseline_land: await probe({ codec: "avc1.42e028", ...base } as VideoEncoderConfig),
    };
  }
  if (c.AudioEncoder) {
    const a = async (codec: string) => {
      try {
        return (
          (
            await AudioEncoder.isConfigSupported({
              codec,
              sampleRate: 48000,
              numberOfChannels: 1,
              bitrate: 128000,
            })
          ).supported ?? false
        );
      } catch (e) {
        return err(e);
      }
    };
    c.audio = { aac: await a("mp4a.40.2"), opus: await a("opus") };
  }
  try {
    c.mediabunny = {
      avc1080: await canEncodeVideo("avc", { width: 1920, height: 1080, bitrate: 6e6 }),
      aac: await canEncodeAudio("aac", { numberOfChannels: 1, sampleRate: 48000, bitrate: 128e3 }),
      video: await getEncodableVideoCodecs(),
      audio: await getEncodableAudioCodecs(),
    };
  } catch (e) {
    c.mediabunny = err(e);
  }
  return c;
}

// ---------------------------------------------------------------------------------------
/** The table SVG at a position, sized to `width` px. */
function tableSvg(position: number, width: number): string {
  const state = snapshotAt(game, position);
  let svg = renderToStaticMarkup(
    <DominoTable game={game} state={state} layout={game.layout} unit={40} />,
  );
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!;
  const height = Math.round((width * Number(m[2])) / Number(m[1]));
  svg = svg.replace(/width="[\d.]+" height="[\d.]+"/, `width="${width}" height="${height}"`);
  return svg;
}

async function rasterise(svg: string): Promise<ImageBitmap> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await createImageBitmap(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const bitmaps: ImageBitmap[] = [];

async function raster(): Promise<Json> {
  const markup: number[] = [];
  const rast: number[] = [];
  for (let p = 0; p <= game.moves.length; p++) {
    let t0 = performance.now();
    const svg = tableSvg(p, 1440);
    markup.push(ms(t0));
    t0 = performance.now();
    bitmaps[p] = await rasterise(svg);
    rast.push(ms(t0));
  }
  const stats = (xs: number[]) => ({
    mean: Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10,
    max: Math.max(...xs),
  });
  return {
    positions: bitmaps.length,
    size: [bitmaps[0].width, bitmaps[0].height],
    markupMs: stats(markup.slice(1)),
    rasteriseMs: stats(rast.slice(1)),
    firstMs: { markup: markup[0], rasterise: rast[0] },
  };
}

// ---------------------------------------------------------------------------------------
/** One frame like the compositor will draw: bg, table bitmap, a flying tile, the info strip. */
function drawFrame(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
) {
  const portrait = h > w;
  ctx.fillStyle = "#1c1a17";
  ctx.fillRect(0, 0, w, h);
  const p = Math.floor(t / 0.5) % bitmaps.length;
  const bmp = bitmaps[p];
  const tw = portrait ? w : 1440;
  const th = (tw * bmp.height) / bmp.width;
  ctx.drawImage(bmp, 0, portrait ? 60 : (h - th) / 2, tw, th);
  // flying tile
  const k = (t % 0.5) / 0.5;
  ctx.save();
  ctx.translate(200 + k * 600, 300 + Math.sin(k * Math.PI) * 120);
  ctx.rotate(k * Math.PI);
  ctx.fillStyle = "#fffdf5";
  ctx.fillRect(-40, -20, 80, 40);
  ctx.restore();
  // info strip
  ctx.fillStyle = "#f4efe3";
  ctx.font = "600 36px system-ui, sans-serif";
  const x = portrait ? 40 : 1480;
  const y = portrait ? th + 140 : 120;
  ctx.fillText(`Move ${p} of ${bitmaps.length - 1}`, x, y);
  ctx.fillText(`t = ${t.toFixed(2)} s`, x, y + 56);
  ctx.fillStyle = "#d7263d";
  ctx.fillRect(x, y + 90, 380 * (1 - k), 16);
}

async function readBack(buf: ArrayBuffer): Promise<Json> {
  const input = new Input({ source: new BlobSource(new Blob([buf])), formats: ALL_FORMATS });
  const r: Json = { duration: await input.computeDuration() };
  const v = await input.getPrimaryVideoTrack();
  if (v) {
    const s = await v.computePacketStats();
    r.video = {
      codec: await v.getCodecParameterString(),
      size: [v.displayWidth, v.displayHeight],
      packets: s.packetCount,
      fps: Math.round(s.averagePacketRate * 100) / 100,
      firstTs: await v.getFirstTimestamp(),
      duration: await v.computeDuration(),
    };
  }
  const a = await input.getPrimaryAudioTrack();
  if (a) {
    r.audio = {
      codec: await a.getCodecParameterString(),
      rate: a.sampleRate,
      channels: a.numberOfChannels,
      firstTs: await a.getFirstTimestamp(),
      duration: await a.computeDuration(),
    };
  }
  return r;
}

const files: { name: string; buf: ArrayBuffer }[] = [];
function keep(name: string, buf: ArrayBuffer) {
  files.push({ name, buf });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "video/mp4" }));
  a.download = name;
  a.textContent = `${name} (${(buf.byteLength / 1e6).toFixed(2)} MB) `;
  document.getElementById("files")!.append(a);
}
(window as unknown as { __files: () => Promise<Record<string, string>> }).__files = async () => {
  // base64 for the runner
  const o: Record<string, string> = {};
  for (const f of files) {
    const bytes = new Uint8Array(f.buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    o[f.name] = btoa(s);
  }
  return o;
};

async function offline(bitrate: number, w: number, h: number, seconds: number): Promise<Json> {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const source = new CanvasSource(canvas, { codec: "avc", bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: 30 });
  await output.start();
  const frames = seconds * 30;
  let drawMs = 0;
  const t0 = performance.now();
  for (let k = 0; k < frames; k++) {
    const d0 = performance.now();
    drawFrame(ctx, w, h, k / 30);
    drawMs += performance.now() - d0;
    await source.add(k / 30, 1 / 30);
  }
  await output.finalize();
  const total = ms(t0);
  const buf = output.target.buffer!;
  keep(`offline-${w}x${h}-${bitrate / 1e6}M.mp4`, buf);
  return {
    seconds,
    bitrate,
    wallMs: total,
    realtimeFactor: Math.round(((seconds * 1000) / total) * 10) / 10,
    drawMsPerFrame: Math.round((drawMs / frames) * 100) / 100,
    bytes: buf.byteLength,
    mbPerMinute: Math.round((buf.byteLength / 1e6) * (60 / seconds) * 10) / 10,
    readBack: await readBack(buf),
  };
}

// ---------------------------------------------------------------------------------------
interface LiveOpts {
  label: string;
  audio: boolean;
  realtime?: boolean;
}

async function live(seconds: number, o: LiveOpts): Promise<Json> {
  const withAudio = o.audio;
  const r: Json = { withAudio, realtime: !!o.realtime };
  results[`${o.label}_stage`] = r;
  r.rafPerSecond = await new Promise<number>((res) => {
    let n = 0;
    const t0 = performance.now();
    const f = (now: number) => (now - t0 < 1000 ? (n++, requestAnimationFrame(f)) : res(n));
    requestAnimationFrame(f);
    setTimeout(() => res(n), 2000);
  });
  r.visibility = document.visibilityState;
  r.stage = "getUserMedia";
  let media: MediaStream;
  try {
    media = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480 },
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (e) {
    return { getUserMedia: err(e) };
  }
  r.tracks = media.getTracks().map((t) => `${t.kind}:${t.label}`);
  const cam = document.createElement("video");
  cam.muted = true;
  cam.playsInline = true;
  cam.srcObject = media;
  r.stage = "cam.play";
  // wait for the camera's first real frame (cameras take a while to warm up)
  const w0 = performance.now();
  await Promise.race([
    (async () => {
      await cam.play();
      await new Promise<void>((res) =>
        "requestVideoFrameCallback" in cam
          ? cam.requestVideoFrameCallback(() => res())
          : cam.readyState >= 2
            ? res()
            : cam.addEventListener("loadeddata", () => res(), { once: true }),
      );
    })(),
    new Promise((res) => setTimeout(res, 10_000)),
  ]);
  r.camWaitMs = ms(w0);
  r.camReady = cam.readyState;
  r.stage = "recording";
  const canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 1080;
  document.getElementById("stage")!.append(canvas);
  const ctx = canvas.getContext("2d")!;
  const t0 = performance.now();
  let frames = 0;
  let worst = 0;
  let last = t0;
  let lastDraw = -Infinity;
  let raf = 0;
  const loop = (now: number) => {
    try {
      draw(now);
    } catch (e) {
      r.loopError = err(e);
      return;
    }
    raf = requestAnimationFrame(loop);
  };
  const draw = (now: number) => {
    // draw at 30 fps whatever the display's refresh rate (120 Hz screens call rAF 120 times)
    if (now - lastDraw < 1000 / 30 - 2) return;
    lastDraw = now;
    worst = Math.max(worst, now - last);
    last = now;
    const t = Math.max(0, (now - t0) / 1000);
    drawFrame(ctx, 1920, 1080, t);
    // PIP, circle, bottom right
    ctx.save();
    ctx.beginPath();
    ctx.arc(1920 - 200, 1080 - 200, 160, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(cam, 1920 - 360 - 53, 1080 - 360, 480, 360);
    ctx.restore();
    // sync marker: white flash for 2 frames at each whole second
    if (t % 1 < 0.066) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, 120, 120);
    }
    frames++;
  };
  raf = requestAnimationFrame(loop);

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const vtrack = canvas.captureStream(30).getVideoTracks()[0];
  const vsrc = new MediaStreamVideoTrackSource(vtrack as MediaStreamVideoTrack, {
    codec: "avc",
    bitrate: 6e6,
    keyFrameInterval: 2,
    latencyMode: o.realtime ? "realtime" : "quality",
  }, { frameRate: 30 });
  output.addVideoTrack(vsrc, { frameRate: 30 });
  const mic = media.getAudioTracks()[0];
  let asrc: MediaStreamAudioTrackSource | null = null;
  if (mic && withAudio) {
    // spike only: Opus when this browser has no AAC encoder, to test capture and sync
    const codec = (await canEncodeAudio("aac", { numberOfChannels: 1, sampleRate: 48000 }))
      ? "aac"
      : "opus";
    r.audioCodec = codec;
    asrc = new MediaStreamAudioTrackSource(mic as MediaStreamAudioTrack, {
      codec,
      bitrate: 128e3,
    });
    output.addAudioTrack(asrc);
  }
  const errors: string[] = [];
  vsrc.errorPromise.catch((e) => errors.push(`video: ${err(e)}`));
  asrc?.errorPromise.catch((e) => errors.push(`audio: ${err(e)}`));
  r.stage = "start";
  const started = await Promise.race([
    output.start().then(() => true),
    new Promise<boolean>((res) => setTimeout(() => res(false), 10_000)),
  ]);
  if (!started) {
    cancelAnimationFrame(raf);
    media.getTracks().forEach((t) => t.stop());
    r.stage = "start timed out";
    return r;
  }
  r.stage = "wait";
  await new Promise((res) => setTimeout(res, seconds * 1000));
  r.stage = "finalize";
  r.framesBeforeFinalize = frames;
  await output.finalize();
  r.stage = "finalized";
  cancelAnimationFrame(raf);
  media.getTracks().forEach((t) => t.stop());
  vtrack.stop();
  const buf = output.target.buffer!;
  keep(`${o.label}-${seconds}s.mp4`, buf);
  Object.assign(r, {
    seconds,
    drawnFrames: frames,
    worstFrameGapMs: Math.round(worst),
    bytes: buf.byteLength,
    errors,
    readBack: await readBack(buf),
  });
  return r;
}

// ---------------------------------------------------------------------------------------
async function step(name: string, fn: () => Promise<unknown>) {
  results.running = name;
  try {
    results[name] = await fn();
  } catch (e) {
    results[name] = { error: err(e) };
  }
  show();
}

async function runAll(withLive: boolean) {
  results.done = false;
  await step("caps", caps);
  await step("raster", raster);
  const ok = (results.caps as Json)?.VideoEncoder;
  if (ok && bitmaps.length) {
    await step("offline_land_6M", () => offline(6e6, 1920, 1080, 10));
    await step("offline_land_4M", () => offline(4e6, 1920, 1080, 10));
    await step("offline_portrait_4M", () => offline(4e6, 1080, 1920, 10));
    if (withLive) {
      const secs = (window as unknown as { __liveSeconds?: number }).__liveSeconds ?? 8;
      // the same recording several times, so a first-run warm-up shows as a difference
      const runs: LiveOpts[] = [
        { label: "live_audio_1", audio: true },
        { label: "live_noaudio", audio: false },
        { label: "live_audio_2", audio: true },
        { label: "live_audio_realtime", audio: true, realtime: true },
      ];
      for (const o of runs) await step(o.label, () => live(secs, o));
      // one line per run, to compare at a glance
      results.liveSummary = runs.map((o) => {
        const x = results[o.label] as Json;
        const rb = (x?.readBack ?? {}) as Json;
        const v = (rb.video ?? {}) as Json;
        const a = (rb.audio ?? {}) as Json;
        return {
          run: o.label,
          camWaitMs: x?.camWaitMs,
          drawn: x?.drawnFrames,
          videoFps: v.fps,
          videoPackets: v.packets,
          videoDur: v.duration,
          audioDur: a.duration ?? null,
          startOffsetMs:
            a.firstTs !== undefined
              ? Math.round(((v.firstTs as number) - (a.firstTs as number)) * 1000)
              : null,
          error: x?.error ?? x?.getUserMedia ?? (x?.errors as string[])?.join("; "),
        };
      });
    }
  }
  results.done = true;
  show();
}

(window as unknown as { __run: (live: boolean) => Promise<void> }).__run = runAll;
document.getElementById("run")!.onclick = () =>
  runAll((document.getElementById("live") as HTMLInputElement).checked);
show();
