/**
 * Recording a commentary (F4.7–F4.12): the live canvas (table, strip and camera picture) and
 * the microphone, encoded together to MP4 (H.264 + AAC) by Mediabunny. Both sources take
 * their timestamps from the same media clock, so the voice stays with the picture; the replay
 * clock is not used for time.
 *
 * With a cover (F4.15) the microphone is silent until the cover has gone: the voice starts with
 * the replay, never over the cover. The microphone then goes through a Web Audio gain that
 * opens at that moment (`unmuteIn`).
 */
import {
  BufferTarget,
  MediaStreamAudioTrackSource,
  MediaStreamVideoTrackSource,
  Mp4OutputFormat,
  Output,
} from "mediabunny";
import { AUDIO_BITRATE, VIDEO_BITRATE } from "./capabilities";
import { FPS } from "./plan";

export interface Recording {
  /** bytes encoded so far, video and audio */
  bytes: () => number;
  packets: () => { video: number; audio: number };
  /** finish the file */
  finish: () => Promise<Blob>;
  /** drop it */
  cancel: () => Promise<void>;
  /** rejects when an encoder fails */
  failed: Promise<never>;
  /** with `muted`: let the microphone through `seconds` from now (a 30 ms fade-in) */
  unmuteIn: (seconds: number) => void;
}

/** Fade-in of the voice when the cover has gone, so it does not start with a click. */
const UNMUTE_RAMP = 0.03;

/**
 * The microphone through a gain that starts closed: the track to record, the gain, and what
 * to release. Null when Web Audio cannot do it (then the microphone is recorded as it is).
 */
async function gatedMic(mic: MediaStreamTrack) {
  if (typeof AudioContext === "undefined") return null;
  const input = mic.clone();
  try {
    const ctx = new AudioContext();
    if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const dest = ctx.createMediaStreamDestination();
    ctx
      .createMediaStreamSource(new MediaStream([input]))
      .connect(gain)
      .connect(dest);
    const track = dest.stream.getAudioTracks()[0];
    const release = () => {
      track.stop();
      input.stop();
      void ctx.close().catch(() => undefined);
    };
    return { ctx, gain, track, release };
  } catch (e) {
    console.warn("the microphone cannot be muted under the cover", e);
    input.stop();
    return null;
  }
}

/**
 * Start recording `canvas` and `mic`. Resolves once both are being captured. `muted`: the
 * microphone is silent until `unmuteIn` (a recording that starts with a cover).
 */
export async function startRecording(
  canvas: HTMLCanvasElement,
  mic: MediaStreamTrack,
  { muted = false }: { muted?: boolean } = {},
): Promise<Recording> {
  const vtrack = canvas.captureStream(FPS).getVideoTracks()[0];
  const gate = muted ? await gatedMic(mic) : null;
  // a clone, so finishing the file never stops the microphone the page still uses
  const atrack = gate?.track ?? mic.clone();
  let bytes = 0;
  const packets = { video: 0, audio: 0 };

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const video = new MediaStreamVideoTrackSource(
    vtrack as MediaStreamVideoTrack,
    {
      codec: "avc",
      bitrate: VIDEO_BITRATE,
      keyFrameInterval: 2,
      onEncodedPacket: (p) => {
        bytes += p.byteLength;
        packets.video++;
      },
    },
    // Firefox has no MediaStreamTrackProcessor: the frame rate must be given
    { frameRate: FPS },
  );
  output.addVideoTrack(video, { frameRate: FPS });
  const audio = new MediaStreamAudioTrackSource(atrack as MediaStreamAudioTrack, {
    codec: "aac",
    bitrate: AUDIO_BITRATE,
    onEncodedPacket: (p) => {
      bytes += p.byteLength;
      packets.audio++;
    },
  });
  output.addAudioTrack(audio);

  const failed = Promise.race([video.errorPromise, audio.errorPromise]) as Promise<never>;
  failed.catch(() => undefined);
  const release = () => {
    vtrack.stop();
    atrack.stop();
    gate?.release();
  };

  try {
    await output.start();
  } catch (e) {
    release();
    throw e;
  }

  return {
    bytes: () => bytes,
    packets: () => ({ ...packets }),
    async finish() {
      try {
        await output.finalize();
      } finally {
        release();
      }
      const buffer = output.target.buffer;
      if (!buffer) throw new Error("the recording is empty");
      return new Blob([buffer], { type: "video/mp4" });
    },
    async cancel() {
      if (output.state !== "finalized" && output.state !== "canceled")
        await output.cancel().catch(() => undefined);
      release();
    },
    failed,
    unmuteIn(seconds) {
      if (!gate) return;
      const at = gate.ctx.currentTime + Math.max(0, seconds);
      gate.gain.gain.setValueAtTime(0, at);
      gate.gain.gain.linearRampToValueAtTime(1, at + UNMUTE_RAMP);
    },
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One second of canvas and microphone, thrown away: `isConfigSupported` is not enough on its
 * own (in the spike, Firefox's microphone source never started). True when both tracks
 * produced packets.
 */
export async function testRecording(
  canvas: HTMLCanvasElement,
  mic: MediaStreamTrack,
  ms = 1000,
): Promise<boolean> {
  let rec: Recording | null = null;
  const starting = startRecording(canvas, mic);
  try {
    rec = await Promise.race([starting, sleep(5000).then(() => null)]);
    if (!rec) {
      // the encoders did not start in time: drop the recording if it ever does
      void starting.then((r) => r.cancel()).catch(() => undefined);
      return false;
    }
    await Promise.race([sleep(ms), rec.failed]);
    // the last packets come out of the encoders a little later
    await sleep(300);
    const p = rec.packets();
    return p.video > 0 && p.audio > 0;
  } catch (e) {
    console.error("test recording", e);
    return false;
  } finally {
    await rec?.cancel();
  }
}

/** Keep the screen on while recording (phones sleep otherwise). Resolves to a release. */
export async function keepAwake(): Promise<() => void> {
  try {
    const lock = await navigator.wakeLock?.request("screen");
    return () => void lock?.release().catch(() => undefined);
  } catch {
    return () => undefined;
  }
}
