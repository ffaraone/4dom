/** F4.18 check (dev only), run by spike/run_rewrite_check.py: the product's rewriteCover() on
 * plain exports (key frame at 3 s) and on a video with sound and key frames every 2 s. */
import i18next from "i18next";
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output } from "mediabunny";
import type { Game } from "../src/api/types";
import { DEFAULT_REPLAY } from "../src/domino/playback";
import fixture from "../src/domino/replay-fixture.json";
import { snapshots } from "../src/domino/timeline";
import { COVER_BACKGROUNDS, loadCoverArt } from "../src/domino/video/cover";
import { exportVideo } from "../src/domino/video/exportVideo";
import { prependCover, rewriteCover } from "../src/domino/video/rewriteCover";
import { MediaStreamAudioTrackSource, MediaStreamVideoTrackSource } from "mediabunny";
import { VIDEO_BITRATE } from "../src/domino/video/capabilities";
import { preset } from "../src/domino/visibility";
import { formatters } from "../src/i18n/format";
import "../src/i18n";

const out: Record<string, unknown> = {};
const files: Record<string, Blob> = {};
const w = window as unknown as Record<string, unknown>;
w.__out = out;
async function b64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
w.__files = async () => {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(files)) o[k] = await b64(v);
  return o;
};

/** like a commentary: a moving picture, a tone, key frames every 2 s, no key frame at 3 s */
async function withSound(seconds: number) {
  const canvas = new OffscreenCanvas(1920, 1080);
  const ctx = canvas.getContext("2d")!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: "avc", bitrate: 4e6, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: 30 });
  let codec: "aac" | "opus" = "opus";
  const aac = await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 1, bitrate: 128000 }).catch(() => ({ supported: false }));
  if (aac.supported) codec = "aac";
  const audio = new AudioBufferSource({ codec, bitrate: 128000 });
  output.addAudioTrack(audio);
  await output.start();
  const ac = new OfflineAudioContext(1, 48000 * seconds, 48000);
  const buf = ac.createBuffer(1, 48000 * seconds, 48000);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = 0.2 * Math.sin((2 * Math.PI * (330 + 55 * (Math.floor(i / 48000) % 6)) * i) / 48000);
  await audio.add(buf);
  for (let k = 0; k < seconds * 30; k++) {
    ctx.fillStyle = `hsl(${(Math.floor(k / 30) * 47) % 360} 60% 35%)`;
    ctx.fillRect(0, 0, 1920, 1080);
    ctx.fillStyle = "white";
    ctx.font = "bold 200px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${(k / 30).toFixed(2)}s`, 960, 600);
    await video.add(k / 30, 1 / 30);
  }
  await output.finalize();
  out.audioCodec = codec;
  return new Blob([output.target.buffer!], { type: "video/mp4" });
}

/** a commentary as the studio records it: a moving canvas and a tone for the microphone */
async function recorded(seconds: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 1080;
  document.body.append(canvas);
  const ctx = canvas.getContext("2d")!;
  const ac = new AudioContext();
  const osc = ac.createOscillator();
  osc.frequency.value = 440;
  const dest = ac.createMediaStreamDestination();
  osc.connect(dest);
  osc.start();
  let on = true;
  const t0 = performance.now();
  const draw = () => {
    if (!on) return;
    const s = (performance.now() - t0) / 1000;
    ctx.fillStyle = `hsl(${(Math.floor(s) * 47) % 360} 60% 35%)`;
    ctx.fillRect(0, 0, 1920, 1080);
    ctx.fillStyle = "white";
    ctx.font = "bold 200px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${s.toFixed(2)}s`, 960, 600);
    requestAnimationFrame(draw);
  };
  draw();
  // recordCommentary.ts's set up, with Opus (no AAC encoder on Linux)
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const vtrack = canvas.captureStream(30).getVideoTracks()[0];
  const video = new MediaStreamVideoTrackSource(vtrack as MediaStreamVideoTrack, { codec: "avc", bitrate: VIDEO_BITRATE, keyFrameInterval: 2 }, { frameRate: 30 });
  output.addVideoTrack(video, { frameRate: 30 });
  const audio = new MediaStreamAudioTrackSource(dest.stream.getAudioTracks()[0] as MediaStreamAudioTrack, { codec: "opus", bitrate: 128000 });
  output.addAudioTrack(audio);
  await output.start();
  await new Promise((r) => setTimeout(r, seconds * 1000));
  await output.finalize();
  vtrack.stop();
  const blob = new Blob([output.target.buffer!], { type: "video/mp4" });
  on = false;
  osc.stop();
  await ac.close();
  canvas.remove();
  return blob;
}

w.__run = async (browser: string) => {
  out.ua = navigator.userAgent;
  await i18next.changeLanguage("en");
  const games = (fixture as unknown as { games: { game: Game }[] }).games.map((s) => s.game);
  const g = { ...games[0], title: "League final", players: ["Ana", "Luis", "Marta", "Pablo"] };
  const fmt = formatters("en");
  const author = { name: "Marta Rodríguez", avatar_url: null };
  const first = await loadCoverArt({ kind: "generated", background: COVER_BACKGROUNDS[1] }, author);
  const next = await loadCoverArt({ kind: "generated", background: COVER_BACKGROUNDS[2] }, author);
  const exportOf = (orientation: "landscape" | "portrait") =>
    exportVideo(
      {
        game: g, layout: g.layout, visibility: [...preset("all")], replay: { ...DEFAULT_REPLAY, speed: 2 },
        options: { orientation, range: [0, 10], titleCard: true, endCard: true, captions: true, countdown: true },
        t: i18next.t, fmt, cover: first,
      },
      () => {}, new AbortController().signal,
    );
  const sources: [string, () => Promise<Blob>, "landscape" | "portrait"][] = [
    ["export", () => exportOf("landscape"), "landscape"],
    ["export-portrait", () => exportOf("portrait"), "portrait"],
    ["sound", () => withSound(12), "landscape"],
  ];
  for (const [name, make, orientation] of sources) {
    try {
      const src = await make();
      files[`${browser}-${name}-src.mp4`] = src;
      const t0 = performance.now();
      const r = await rewriteCover(
        src,
        { game: g, layout: g.layout, snaps: snapshots(g), visibility: preset("all"), options: { orientation }, plan: { from: 0, to: 10 }, t: i18next.t, fmt, cover: next },
        () => {}, new AbortController().signal,
      );
      files[`${browser}-${name}-new.mp4`] = r.blob;
      out[name] = { ms: Math.round(performance.now() - t0), mode: r.mode, reencoded: r.reencoded, in: src.size, out: r.blob.size };
    } catch (e) {
      out[name] = { error: String(e), stack: (e as Error).stack };
    }
  }
  // a commentary just recorded: the cover goes before it
  try {
    const src = await recorded(6);
    files[`${browser}-recorded-src.mp4`] = src;
    const t0 = performance.now();
    const r = await prependCover(
      src,
      { game: g, layout: g.layout, snaps: snapshots(g), visibility: preset("all"), options: { orientation: "landscape" }, plan: { from: 0, to: 10 }, t: i18next.t, fmt, cover: next },
      () => {}, new AbortController().signal,
    );
    files[`${browser}-recorded-new.mp4`] = r.blob;
    out.recorded = { ms: Math.round(performance.now() - t0), mode: r.mode, reencoded: r.reencoded, in: src.size, out: r.blob.size };
  } catch (e) {
    out.recorded = { error: String(e), stack: (e as Error).stack };
  }
  out.done = true;
};
