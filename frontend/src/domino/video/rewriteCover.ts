/**
 * Change the cover of a saved video (F4.18), in the browser: the first 3 s of the MP4 are
 * made again with the new cover, and the rest is copied without encoding it again.
 *
 * 1. K is the first video key frame at or after the cover's end (3 s). Plain exports have
 *    one at exactly 3 s; a commentary has one within the next 2 s.
 * 2. A `VideoEncoder` set up like the original encodes the new head: the cover for [0, 3 s),
 *    fading in its last 0.5 s into the frame at 3 s, then the original frames of [3 s, K),
 *    decoded and encoded again.
 * 3. When the head's SPS and PPS are those of the original, the video packets from K on are
 *    copied; otherwise (another encoder, another browser) every frame from K on is encoded
 *    again. Audio packets are always copied, so the voice stays where it was.
 *
 * `prependCover` does the same for a commentary just recorded, which has no cover: the cover
 * goes before it (fading into its first frame) and every packet, video and audio, moves 3 s
 * later, so nothing that was said or shown is covered. The audio then starts at 3 s (an empty
 * edit in the MP4).
 *
 * See the spike results in specs/design/F4-video-export.md. Loaded on demand, like the export.
 */
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSampleSink,
} from "mediabunny";
import { VIDEO_BITRATE } from "./capabilities";
import { type CompositorArgs, createCompositor, loadFonts } from "./compose";
import { FADE_SECONDS, FPS, TITLE_SECONDS } from "./plan";

const T = TITLE_SECONDS;

export interface RewriteResult {
  blob: Blob;
  /** "head": the frames after the cover were copied; "full": they were encoded again */
  mode: "head" | "full";
  /** video frames encoded again after the cover */
  reencoded: number;
}

const bytesOf = (d: AllowSharedBufferSource | undefined): Uint8Array | null => {
  if (!d) return null;
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  return new Uint8Array(d as ArrayBufferLike);
};

/**
 * The SPS and PPS NAL units of an `avcC` box (an H.264 decoder config). Tolerates the one
 * Firefox's `VideoEncoder` hands out, with each unit's header byte written twice, and gives
 * the plain units. Null for anything that is not an `avcC`.
 */
export function paramSets(d: Uint8Array | null): { sps: Uint8Array[]; pps: Uint8Array[] } | null {
  if (!d || d.length < 7 || d[0] !== 1) return null;
  let i = 5;
  const read = (count: number) => {
    const units: Uint8Array[] = [];
    for (let n = 0; n < count; n++) {
      if (i + 2 > d.length) return null;
      const len = (d[i] << 8) | d[i + 1];
      if (i + 2 + len > d.length) return null;
      let nal = d.subarray(i + 2, i + 2 + len);
      if (nal.length > 1 && nal[0] === nal[1]) nal = nal.subarray(1);
      units.push(nal);
      i += 2 + len;
    }
    return units;
  };
  const sps = read(d[i++] & 0x1f);
  if (!sps || i >= d.length) return null;
  const pps = read(d[i++]);
  return pps ? { sps, pps } : null;
}

const same = (a: Uint8Array[], b: Uint8Array[]) =>
  a.length === b.length &&
  a.every((x, i) => x.length === b[i].length && x.every((v, j) => v === b[i][j]));

/** A well-formed `avcC` (4-byte lengths) for these parameter sets. */
export function avcc(sets: { sps: Uint8Array[]; pps: Uint8Array[] }): Uint8Array {
  const first = sets.sps[0];
  const parts: number[] = [1, first[1], first[2], first[3], 0xff, 0xe0 | sets.sps.length];
  for (const u of sets.sps) parts.push(u.length >> 8, u.length & 0xff, ...u);
  parts.push(sets.pps.length);
  for (const u of sets.pps) parts.push(u.length >> 8, u.length & 0xff, ...u);
  return new Uint8Array(parts);
}

function checkAbort(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("cover change cancelled", "AbortError");
}

/**
 * The video `src` with a new cover in place of its first 3 s. `args` are the compositor's (the
 * game, the video's format, range and language, and the new cover). `onProgress` gets 0..1.
 */
export function rewriteCover(
  src: Blob,
  args: CompositorArgs,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<RewriteResult> {
  return withCover(src, args, onProgress, signal, false);
}

/** The video `src` with a cover put before it: 3 s longer. */
export function prependCover(
  src: Blob,
  args: CompositorArgs,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<RewriteResult> {
  return withCover(src, args, onProgress, signal, true);
}

async function withCover(
  src: Blob,
  args: CompositorArgs,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
  prepend: boolean,
): Promise<RewriteResult> {
  // where the original's frames start, and how much later they go
  const from = prepend ? 0 : T;
  const shift = prepend ? T : 0;
  await loadFonts();
  const input = new Input({ source: new BlobSource(src), formats: ALL_FORMATS });
  const compositor = createCompositor(args);
  const encoders: VideoEncoder[] = [];
  let output: Output | null = null;
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt) throw new Error("the file has no video track");
    const at = await input.getPrimaryAudioTrack();
    const vcfg = await vt.getDecoderConfig();
    const codec = await vt.getCodecParameterString();
    if (!vcfg || !codec) throw new Error("the video track cannot be decoded here");
    const W = vt.codedWidth;
    const H = vt.codedHeight;
    const duration = await input.computeDuration();
    const vsink = new EncodedPacketSink(vt);

    // prepending: the first packet, a key frame (a recording's may start a little after 0)
    let key = prepend ? await vsink.getFirstPacket() : await vsink.getKeyPacket(from);
    if (key && !prepend && key.timestamp < from - 1e-3) key = await vsink.getNextKeyPacket(key);
    if (key && key.type !== "key") key = await vsink.getNextKeyPacket(key);
    const K = key ? key.timestamp : Infinity;

    // the head (and, in the fallback, every frame), encoded with WebCodecs directly so its
    // decoder config can be checked before anything is written
    const queue: { chunk: EncodedVideoChunk; meta?: EncodedVideoChunkMetadata }[] = [];
    let encError: unknown = null;
    const enc = new VideoEncoder({
      output: (chunk, meta) => queue.push({ chunk, meta }),
      error: (e) => (encError = e),
    });
    encoders.push(enc);
    enc.configure({
      codec,
      width: W,
      height: H,
      bitrate: VIDEO_BITRATE,
      framerate: FPS,
      avc: { format: "avc" },
    });

    const canvas = new OffscreenCanvas(W, H);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas context");
    const samples = new VideoSampleSink(vt);

    // the frame the cover fades into
    let base: ImageBitmap | null = null;
    const baseSample = await samples.getSample(from);
    if (baseSample) {
      const frame = baseSample.toVideoFrame();
      base = await createImageBitmap(frame);
      frame.close();
      baseSample.close();
    }
    await compositor.prepare({
      card: { kind: "title", opacity: 1 },
      base: { position: args.plan.from, kind: "rest" },
      position: args.plan.from,
    });

    let encoded = 0;
    let lastKey = -Infinity;
    const push = async (timestamp: number, duration: number) => {
      // a key frame every 2 s, as the original
      const keyFrame = encoded === 0 || timestamp - lastKey >= 2 - 1e-6;
      if (keyFrame) lastKey = timestamp;
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round(timestamp * 1e6),
        duration: Math.round(duration * 1e6),
      });
      enc.encode(frame, { keyFrame });
      frame.close();
      encoded++;
      while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1));
      if (encError) throw encError;
    };

    // the cover
    const coverFrames = Math.round(T * FPS);
    for (let i = 0; i < coverFrames; i++) {
      checkAbort(signal);
      const t = i / FPS;
      const opacity = Math.min(1, (T - t) / FADE_SECONDS);
      if (opacity < 1) {
        if (base) ctx.drawImage(base, 0, 0, W, H);
        else ctx.clearRect(0, 0, W, H);
      }
      compositor.drawTitle(ctx, opacity);
      await push(t, 1 / FPS);
      onProgress((0.3 * i) / coverFrames);
    }
    base?.close();

    // the original frames up to the key frame, encoded again
    const reencodeFrom = async (start: number, to: number) => {
      let n = 0;
      for await (const s of samples.samples(start, to)) {
        checkAbort(signal);
        if (s.timestamp >= to - 1e-3) {
          s.close();
          break;
        }
        s.draw(ctx, 0, 0, W, H);
        const { timestamp, duration: d } = s;
        s.close();
        await push(timestamp + shift, d || 1 / FPS);
        n++;
        if (Number.isFinite(duration) && duration > 0)
          onProgress(Math.min(0.95, 0.3 + (0.65 * timestamp) / duration));
      }
      return n;
    };
    let reencoded = K > from ? await reencodeFrom(from, K) : 0;
    await enc.flush();
    if (encError) throw encError;

    const head = queue.splice(0);
    const headCfg = head[0]?.meta?.decoderConfig;
    const original = paramSets(bytesOf(vcfg.description));
    const mine = paramSets(bytesOf(headCfg?.description));
    const copy =
      !!key && !!original && !!mine && same(original.sps, mine.sps) && same(original.pps, mine.pps);
    const mode: RewriteResult["mode"] = copy ? "head" : "full";
    // the copied packets decode with the original's config; encoded ones with a clean copy of
    // the encoder's (Firefox's is malformed)
    const decoderConfig: VideoDecoderConfig =
      copy || !headCfg || !mine ? vcfg : { ...headCfg, description: avcc(mine) };

    output = new Output({
      format: new Mp4OutputFormat({ fastStart: "in-memory" }),
      target: new BufferTarget(),
    });
    const vsrc = new EncodedVideoPacketSource("avc");
    output.addVideoTrack(vsrc, { frameRate: FPS });
    let asrc: EncodedAudioPacketSource | null = null;
    if (at?.codec) {
      asrc = new EncodedAudioPacketSource(at.codec);
      output.addAudioTrack(asrc);
    }
    await output.start();

    let first = true;
    const write = async (chunks: typeof head) => {
      for (const { chunk } of chunks) {
        await vsrc.add(
          EncodedPacket.fromEncodedChunk(chunk),
          first ? { decoderConfig } : undefined,
        );
        first = false;
      }
    };
    await write(head);

    if (copy && key) {
      for await (const p of vsink.packets(key)) {
        checkAbort(signal);
        await vsrc.add(shift ? p.clone({ timestamp: p.timestamp + shift }) : p);
        if (Number.isFinite(duration) && duration > 0)
          onProgress(Math.min(0.95, 0.3 + (0.65 * p.timestamp) / duration));
      }
    } else if (Number.isFinite(K)) {
      // the fallback: every frame from K on, encoded again, written as it comes
      for await (const s of samples.samples(K)) {
        checkAbort(signal);
        s.draw(ctx, 0, 0, W, H);
        const { timestamp, duration: d } = s;
        s.close();
        await push(timestamp + shift, d || 1 / FPS);
        reencoded++;
        await write(queue.splice(0));
        if (Number.isFinite(duration) && duration > 0)
          onProgress(Math.min(0.95, 0.3 + (0.65 * timestamp) / duration));
      }
      await enc.flush();
      if (encError) throw encError;
      await write(queue.splice(0));
    }
    enc.close();

    if (at && asrc) {
      const acfg = await at.getDecoderConfig();
      const asink = new EncodedPacketSink(at);
      let afirst = true;
      for await (const p of asink.packets()) {
        checkAbort(signal);
        await asrc.add(
          shift ? p.clone({ timestamp: p.timestamp + shift }) : p,
          afirst && acfg ? { decoderConfig: acfg } : undefined,
        );
        afirst = false;
      }
    }
    await output.finalize();
    onProgress(1);
    const buffer = (output.target as BufferTarget).buffer;
    if (!buffer) throw new Error("the video is empty");
    return { blob: new Blob([buffer], { type: "video/mp4" }), mode, reencoded };
  } catch (e) {
    if (output && output.state !== "finalized" && output.state !== "canceled")
      await output.cancel().catch(() => undefined);
    throw e;
  } finally {
    for (const e of encoders) if (e.state !== "closed") e.close();
    compositor.dispose();
    input.dispose();
  }
}
