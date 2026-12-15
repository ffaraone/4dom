/**
 * F4.18 spike (dev only), run by spike/run_cover.py: can the browser replace the first 3 s of
 * a saved MP4 (the cover) and copy the rest of the file without encoding it again?
 *
 * For each source video it:
 * 1. finds the first video key frame at or after the cover's end (T = 3 s), K;
 * 2. encodes a new head with WebCodecs: the new cover for [0, T) (fading, in its last 0.5 s,
 *    into the frame at T) and the original frames of [T, K), decoded and encoded again;
 * 3. writes a new MP4: the head's packets, then the original video packets from K on, copied,
 *    and every audio packet copied;
 * 4. reports whether the head's decoder config (SPS/PPS, the `avcC` box) equals the original's.
 *
 * Mode "full" re-encodes every video frame instead (the fallback), to time it.
 */
import {
  ALL_FORMATS,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSource,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSampleSink,
} from "mediabunny";
import i18next from "i18next";
import type { Game } from "../src/api/types";
import { DEFAULT_REPLAY } from "../src/domino/playback";
import fixture from "../src/domino/replay-fixture.json";
import { exportVideo } from "../src/domino/video/exportVideo";
import { preset } from "../src/domino/visibility";
import { formatters } from "../src/i18n/format";
import "../src/i18n";

const FPS = 30;
const T = 3;
const FADE = 0.5;
const BITRATE = 4_000_000;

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

function bytesOf(d: AllowSharedBufferSource | undefined): Uint8Array | null {
  if (!d) return null;
  if (d instanceof ArrayBuffer) return new Uint8Array(d);
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  return new Uint8Array(d as ArrayBufferLike);
}
const hex = (b: Uint8Array | null) =>
  b ? Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("") : null;


/** SPS and PPS NAL units of an avcC box; tolerant of Firefox's malformed one (header byte
 * repeated, reserved bits clear), which it normalises to the plain NAL unit. */
function paramSets(d: Uint8Array | null): string[] | null {
  if (!d || d.length < 7 || d[0] !== 1) return null;
  const sets: string[] = [];
  let i = 5;
  const read = (count: number) => {
    for (let n = 0; n < count; n++) {
      const len = (d[i] << 8) | d[i + 1];
      let nal = d.subarray(i + 2, i + 2 + len);
      if (nal.length > 1 && nal[0] === nal[1]) nal = nal.subarray(1);
      sets.push(hex(nal)!);
      i += 2 + len;
    }
  };
  read(d[i++] & 0x1f);
  read(d[i++]);
  return sets;
}

/** A synthetic source: a big frame counter on a colour that changes every second, a tone. */
async function synthetic(opts: { seconds: number; audio: boolean; keyAtT: boolean; w: number; h: number }) {
  const canvas = new OffscreenCanvas(opts.w, opts.h);
  const ctx = canvas.getContext("2d")!;
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const video = new CanvasSource(canvas, { codec: "avc", bitrate: BITRATE, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: FPS });
  let audioCodec: string | null = null;
  let audio: AudioBufferSource | null = null;
  if (opts.audio) {
    for (const [codec, str] of [
      ["aac", "mp4a.40.2"],
      ["opus", "opus"],
    ] as const) {
      const ok = await AudioEncoder.isConfigSupported({
        codec: str,
        sampleRate: 48000,
        numberOfChannels: 1,
        bitrate: 128000,
      }).catch(() => ({ supported: false }));
      if (ok.supported) {
        audioCodec = codec;
        break;
      }
    }
    if (audioCodec) {
      audio = new AudioBufferSource({ codec: audioCodec as "aac" | "opus", bitrate: 128000 });
      output.addAudioTrack(audio);
    }
  }
  await output.start();
  if (audio) {
    // a tone whose pitch changes every second: easy to hear a cut in the copy
    const ac = new OfflineAudioContext(1, 48000 * opts.seconds, 48000);
    const buf = ac.createBuffer(1, 48000 * opts.seconds, 48000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      const s = Math.floor(i / 48000);
      ch[i] = 0.2 * Math.sin((2 * Math.PI * (330 + 55 * (s % 6)) * i) / 48000);
    }
    await audio.add(buf);
  }
  const frames = opts.seconds * FPS;
  for (let k = 0; k < frames; k++) {
    const s = Math.floor(k / FPS);
    ctx.fillStyle = `hsl(${(s * 47) % 360} 60% 35%)`;
    ctx.fillRect(0, 0, opts.w, opts.h);
    ctx.fillStyle = "white";
    ctx.font = "bold 200px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${(k / FPS).toFixed(2)}s`, opts.w / 2, opts.h / 2);
    ctx.fillRect(((k % FPS) / FPS) * opts.w, opts.h - 60, 40, 60);
    const key = opts.keyAtT && k === T * FPS;
    await video.add(k / FPS, 1 / FPS, key ? { keyFrame: true } : undefined);
  }
  await output.finalize();
  return { blob: new Blob([output.target.buffer!], { type: "video/mp4" }), audioCodec };
}

/** The new cover at time t (< T): a gradient, a label, and a fade into `base` at its end. */
function drawCover(ctx: OffscreenCanvasRenderingContext2D, w: number, h: number, t: number, base: ImageBitmap | null) {
  if (base) ctx.drawImage(base, 0, 0, w, h);
  const left = T - t;
  ctx.globalAlpha = Math.min(1, left / FADE);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#0b3d2e");
  g.addColorStop(1, "#d4a017");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "white";
  ctx.font = "bold 120px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("NEW COVER", w / 2, h / 2);
  ctx.font = "60px sans-serif";
  ctx.fillText(t.toFixed(2), w / 2, h / 2 + 120);
  ctx.globalAlpha = 1;
}


async function rewriteHead(src: Blob, mode: "head" | "full") {
  const t0 = performance.now();
  const input = new Input({ source: new BlobSource(src), formats: ALL_FORMATS });
  const vt = (await input.getPrimaryVideoTrack())!;
  const at = await input.getPrimaryAudioTrack();
  const vcfg = (await vt.getDecoderConfig())!;
  const codecStr = (await vt.getCodecParameterString())!;
  const W = vt.codedWidth;
  const H = vt.codedHeight;
  const vsink = new EncodedPacketSink(vt);

  let key: EncodedPacket | null = null;
  if (mode === "head") {
    key = await vsink.getKeyPacket(T);
    if (key && key.timestamp < T - 1e-3) key = await vsink.getNextKeyPacket(key);
  }
  const K = key ? key.timestamp : Infinity;

  const chunks: { chunk: EncodedVideoChunk; meta?: EncodedVideoChunkMetadata }[] = [];
  let encError: unknown = null;
  const enc = new VideoEncoder({
    output: (chunk, meta) => chunks.push({ chunk, meta }),
    error: (e) => (encError = e),
  });
  enc.configure({ codec: codecStr, width: W, height: H, bitrate: BITRATE, framerate: FPS, avc: { format: "avc" } });

  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d")!;
  const samples = new VideoSampleSink(vt);
  let base: ImageBitmap | null = null;
  const baseSample = await samples.getSample(T);
  if (baseSample) {
    const f = baseSample.toVideoFrame();
    base = await createImageBitmap(f);
    f.close();
    baseSample.close();
  }

  let k = 0;
  const push = async (timestamp: number) => {
    const frame = new VideoFrame(canvas, { timestamp: Math.round(timestamp * 1e6), duration: Math.round(1e6 / FPS) });
    enc.encode(frame, { keyFrame: k % (2 * FPS) === 0 });
    frame.close();
    k++;
    while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1));
  };
  // the cover
  for (let i = 0; i < T * FPS; i++) {
    drawCover(ctx, W, H, i / FPS, base);
    await push(i / FPS);
  }
  // the original frames of [T, K), decoded and encoded again
  let reencoded = 0;
  for await (const s of samples.samples(T, K)) {
    if (s.timestamp >= K - 1e-3) {
      s.close();
      break;
    }
    s.draw(ctx, 0, 0, W, H);
    const ts = s.timestamp;
    s.close();
    await push(ts);
    reencoded++;
  }
  await enc.flush();
  enc.close();
  if (encError) throw encError;

  const headCfg = chunks[0]?.meta?.decoderConfig;
  const origDesc = hex(bytesOf(vcfg.description));
  const headDesc = hex(bytesOf(headCfg?.description));
  const origSets = paramSets(bytesOf(vcfg.description));
  const headSets = paramSets(bytesOf(headCfg?.description));
  const setsEqual = !!origSets && JSON.stringify(origSets) === JSON.stringify(headSets);

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const vsrc = new EncodedVideoPacketSource("avc");
  output.addVideoTrack(vsrc, { frameRate: FPS });
  let asrc: EncodedAudioPacketSource | null = null;
  if (at) {
    asrc = new EncodedAudioPacketSource(at.codec!);
    output.addAudioTrack(asrc);
  }
  await output.start();
  // the head carries its own decoder config; the copied part must decode with the same one
  let first = true;
  for (const { chunk } of chunks) {
    await vsrc.add(EncodedPacket.fromEncodedChunk(chunk), first ? { decoderConfig: setsEqual || !headCfg ? vcfg : headCfg } : undefined);
    first = false;
  }
  let copied = 0;
  if (key) {
    for await (const p of vsink.packets(key)) {
      await vsrc.add(p);
      copied++;
    }
  }
  let audioPackets = 0;
  if (at && asrc) {
    const acfg = (await at.getDecoderConfig())!;
    const asink = new EncodedPacketSink(at);
    let afirst = true;
    for await (const p of asink.packets()) {
      await asrc.add(p, afirst ? { decoderConfig: acfg } : undefined);
      afirst = false;
      audioPackets++;
    }
  }
  await output.finalize();
  const blob = new Blob([output.target.buffer!], { type: "video/mp4" });
  return {
    ms: Math.round(performance.now() - t0),
    codec: codecStr,
    keyAt: Number.isFinite(K) ? K : null,
    headPackets: chunks.length,
    reencodedAfterCover: reencoded,
    copiedPackets: copied,
    audioPackets,
    configEqual: origDesc === headDesc,
    setsEqual,
    origDesc,
    headDesc,
    inBytes: src.size,
    outBytes: blob.size,
    blob,
  };
}

w.__run = async (browser: string) => {
  out.ua = navigator.userAgent;
  await i18next.changeLanguage("en");
  const sources: [string, () => Promise<Blob>][] = [
    ["syn-key2s-audio", async () => {
      const r = await synthetic({ seconds: 10, audio: true, keyAtT: false, w: 1920, h: 1080 });
      out.audioCodec = r.audioCodec;
      return r.blob;
    }],
    ["syn-keyAt3-noaudio", async () => (await synthetic({ seconds: 10, audio: false, keyAtT: true, w: 1920, h: 1080 })).blob],
    ["syn-portrait", async () => (await synthetic({ seconds: 8, audio: false, keyAtT: true, w: 1080, h: 1920 })).blob],
    ["real-export", async () => {
      const games = (fixture as unknown as { games: { game: Game }[] }).games.map((s) => s.game);
      const g = { ...games[0], title: "Sample hand", players: ["Ana", "Luis", "Marta", "Pablo"] };
      return exportVideo(
        {
          game: g,
          layout: g.layout,
          visibility: [...preset("all")],
          replay: { ...DEFAULT_REPLAY, speed: 2 },
          options: { orientation: "landscape", range: [0, g.moves.length], titleCard: true, endCard: true, captions: true, countdown: true },
          t: i18next.t,
          fmt: formatters("en"),
        },
        () => {},
        new AbortController().signal,
      );
    }],
  ];
  for (const [name, make] of sources) {
    const r: Record<string, unknown> = {};
    out[name] = r;
    try {
      const src = await make();
      files[`${browser}-${name}-src.mp4`] = src;
      for (const mode of ["head", "full"] as const) {
        try {
          const { blob, ...res } = await rewriteHead(src, mode);
          files[`${browser}-${name}-${mode}.mp4`] = blob;
          r[mode] = res;
        } catch (e) {
          r[mode] = { error: String(e), stack: (e as Error).stack };
        }
      }
    } catch (e) {
      r.error = String(e);
    }
  }
  out.done = true;
  (document.getElementById("out") as HTMLElement).textContent = JSON.stringify(out, null, 2);
};
