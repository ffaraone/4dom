/**
 * Recording a commentary (F4.7–F4.12), in place of the table on the Replay tab. The replay
 * panel stays beside it, so the commentator uses every playback control and key while
 * recording. The view draws the live frame (table, strip, camera picture) on a canvas at
 * 30 fps; after *Record* that canvas and the microphone are encoded to MP4.
 *
 * Loaded on demand (React.lazy): it brings the compositor and Mediabunny with it.
 */
import { Circle, Mic, Square, Video as VideoIcon } from "lucide-react";
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PressEvent } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { NativeSelect } from "@/components/base/select/select-native";
import { api } from "../api/client";
import type {
  Game,
  GameState,
  LayoutSettings,
  Orientation,
  PipCorner,
  PipShape,
  PipSize,
  VideoSettings,
} from "../api/types";
import { useAuth } from "../auth/AuthContext";
import type { Segment } from "../domino/playback";
import type { ReplayClock } from "../domino/useReplayClock";
import {
  type Compositor,
  FRAME,
  createCompositor,
  drawCoverStill,
  drawPip,
  loadFonts,
} from "../domino/video/compose";
import {
  type LiveOptions,
  LiveSession,
  MAX_BYTES,
  MAX_SECONDS,
  type PipRect,
  type StopReason,
  inRect,
  jumpFade,
  nearestCorner,
  pipRect,
} from "../domino/video/live";
import { type CoverChoice, coverMeta, initialCover } from "../domino/video/cover";
import { FPS, type FrameSpec, TITLE_SECONDS } from "../domino/video/plan";
import type { CompositorArgs } from "../domino/video/compose";
import {
  type Recording,
  keepAwake,
  startRecording,
  testRecording,
} from "../domino/video/recordCommentary";
import { videoSettings } from "../domino/video/settings";
import type { Visibility } from "../domino/visibility";
import { useFormat } from "../i18n/format";
import { ConfirmDialog } from "./AppModal";
import { CoverPicker, useCoverArt } from "./CoverPicker";
import { Notice } from "./Notice";
import { RecordingPreview, type RecordingResult } from "./RecordingPreview";
import { formatLength } from "./VideoExportDialog";

interface Props {
  game: Game;
  layout: LayoutSettings;
  timeline: Segment[];
  snaps: (GameState | null)[];
  clock: ReplayClock;
  /** the saved hand visibility */
  visibility: Visibility;
  /** every hand face up for now (the Reveal button) */
  reveal: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** recording, or a recording not saved yet: the page should not be left */
  onBusy: (busy: boolean) => void;
}

type Stage = "setup" | "countdown" | "recording" | "finishing" | "preview";
type NoticeKind = StopReason | "hidden" | "failed" | "noCover" | null;

const CAMERA_KEY = "4dom.video.camera";
const MIC_KEY = "4dom.video.mic";
const readKey = (key: string) => globalThis.localStorage?.getItem(key) ?? "";
const ORIENTATIONS: Orientation[] = ["landscape", "portrait"];
const SHAPES: PipShape[] = ["rect", "circle"];
const SIZES: PipSize[] = ["s", "m", "l"];
const CORNERS: PipCorner[] = ["tl", "tr", "bl", "br"];
/** about 10 MB a minute (see the spike results), for "room for about 12 min" */
const BYTES_PER_SECOND = (10 * 1024 * 1024) / 60;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The camera and the microphone, asked for again when the choice or a device changes. */
function useMedia(on: boolean, wantCamera: boolean, cameraId: string, micId: string) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<{ camera?: boolean; mic?: boolean }>({});
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!on) return;
    let live = true;
    let got: MediaStream | null = null;
    const audio: MediaTrackConstraints = {
      deviceId: micId ? { ideal: micId } : undefined,
      echoCancellation: true,
      noiseSuppression: true,
    };
    const video: MediaTrackConstraints = {
      deviceId: cameraId ? { ideal: cameraId } : undefined,
      width: { ideal: 1280 },
      height: { ideal: 720 },
    };
    setAsking(true);
    void (async () => {
      let cameraFailed = false;
      if (wantCamera) {
        try {
          got = await navigator.mediaDevices.getUserMedia({ audio, video });
        } catch (e) {
          // refused or missing: go on with the microphone only (acceptance criterion)
          console.warn("camera", e);
          cameraFailed = true;
        }
      }
      if (!got) {
        try {
          got = await navigator.mediaDevices.getUserMedia({ audio });
        } catch (e) {
          console.warn("microphone", e);
          if (live) {
            setError({ camera: cameraFailed, mic: true });
            setAsking(false);
          }
          return;
        }
      }
      if (!live) {
        got.getTracks().forEach((track) => track.stop());
        return;
      }
      setStream(got);
      setError({ camera: cameraFailed });
      setAsking(false);
    })();
    return () => {
      live = false;
      got?.getTracks().forEach((track) => track.stop());
      setStream(null);
    };
  }, [on, wantCamera, cameraId, micId]);
  return { stream, error, asking };
}

/** The cameras and microphones, with their names once permission is given. */
function useDevices(stream: MediaStream | null) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    if (!stream) return;
    const load = () =>
      void navigator.mediaDevices
        .enumerateDevices()
        .then(setDevices)
        .catch(() => undefined);
    load();
    navigator.mediaDevices.addEventListener?.("devicechange", load);
    return () => navigator.mediaDevices.removeEventListener?.("devicechange", load);
  }, [stream]);
  return devices;
}

/** A bar that follows the microphone's level, so the commentator sees they are heard. */
function MicMeter({ track, label }: { track: MediaStreamTrack; label: string }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    let raf = 0;
    const tick = () => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const x of data) sum += x * x;
      const rms = Math.sqrt(sum / data.length);
      // about -50 dB → 0, -10 dB → 1
      const level = Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-9) + 50) / 40));
      if (bar.current) bar.current.style.width = `${level * 100}%`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      source.disconnect();
      void ctx.close();
    };
  }, [track]);
  return (
    <div className="flex items-center gap-2" aria-label={label} role="img">
      <Mic className="size-4 text-fg-quaternary" aria-hidden="true" />
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-quaternary">
        <div ref={bar} className="h-full w-0 rounded-full bg-success-solid" />
      </div>
    </div>
  );
}

/** Segmented choice, styled like the replay's speed buttons. */
function Choice<T extends string>({
  label,
  value,
  options,
  text,
  onChange,
}: {
  label: string;
  value: T;
  options: T[];
  text: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium text-secondary">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            className={value === o ? "on" : ""}
            onClick={() => onChange(o)}
          >
            {text(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

interface Loop {
  compositor: Compositor | null;
  scene: OffscreenCanvas | null;
  prev: OffscreenCanvas | null;
  /** the clock's jump counter and the reveal at the last frame: a change cross-fades */
  version: number;
  reveal: boolean;
  fadePending: boolean;
  jumpAt: number | null;
  preparing: boolean;
  recording: Recording | null;
  finishing: boolean;
  drag: { x: number; y: number; dx: number; dy: number } | null;
  lastDraw: number;
  wasHidden: boolean;
}

export default function CommentaryStudio({
  game,
  layout,
  timeline,
  snaps,
  clock,
  visibility,
  reveal,
  onClose,
  onSaved,
  onBusy,
}: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { user, setVideo } = useAuth();
  const video = videoSettings(user?.video);
  const n = game.moves.length;

  const [stage, setStage] = useState<Stage>("setup");
  const [count, setCount] = useState(3);
  const [notice, setNotice] = useState<NoticeKind>(null);
  const [cameraId, setCameraId] = useState(() => readKey(CAMERA_KEY));
  const [micId, setMicId] = useState(() => readKey(MIC_KEY));
  const media = useMedia(true, video.camera, cameraId, micId);
  const devices = useDevices(media.stream);
  const micTrack = media.stream?.getAudioTracks()[0] ?? null;
  const camTrack = media.stream?.getVideoTracks()[0] ?? null;
  const [camReady, setCamReady] = useState(false);
  const [test, setTest] = useState<"running" | "ok" | "failed">("running");
  const [space, setSpace] = useState<{ free: number; limit: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<RecordingResult | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [coverProgress, setCoverProgress] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelled = useRef(false);
  const release = useRef<(() => void) | null>(null);
  const [cover, setCover] = useState<CoverChoice>(() => initialCover(video.title_card));
  const { art: coverArt, ready: coverReady } = useCoverArt(cover, user);

  const options: LiveOptions = useMemo(
    () => ({
      captions: video.captions,
      countdown: video.countdown,
      // the cover is put before the recording once it is made (`finish`): never on screen
      titleCard: false,
      endCard: video.end_card,
      pauseMark: video.pause_mark,
    }),
    [video.captions, video.countdown, video.end_card, video.pause_mark],
  );

  // one session per view; a retake resets it
  const visKey = visibility.map(Number).join("");
  const sessionRef = useRef<LiveSession | null>(null);
  sessionRef.current ??= new LiveSession({ timeline, game, snaps, visibility, options });
  const session = sessionRef.current;

  const loop = useRef<Loop>({
    compositor: null,
    scene: null,
    prev: null,
    version: clock.version,
    reveal,
    fadePending: false,
    jumpAt: null,
    preparing: false,
    recording: null,
    finishing: false,
    drag: null,
    lastDraw: 0,
    wasHidden: false,
  });

  // what the draw loop reads on every frame
  const live = useRef({ clock, reveal, video, timeline, options, camera: !!camTrack, space });
  live.current = { clock, reveal, video, timeline, options, camera: !!camTrack, space };

  useEffect(() => onBusy(stage !== "setup"), [stage, onBusy]);

  // the table pictures for this game and format; made again when they change
  const layoutKey = JSON.stringify(layout);
  useEffect(() => {
    const l = loop.current;
    session.update({ game, snaps, visibility });
    const compositor = createCompositor({
      game,
      layout,
      snaps,
      visibility,
      options: { orientation: video.orientation },
      plan: session.plan,
      t,
      fmt,
      cacheSize: 12,
    });
    const { w, h } = compositor.size;
    const canvas = canvasRef.current;
    if (canvas && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
    }
    l.scene = new OffscreenCanvas(w, h);
    l.prev = new OffscreenCanvas(w, h);
    l.preparing = false;
    void loadFonts().then(() => {
      l.compositor = compositor;
    });
    return () => {
      if (l.compositor === compositor) l.compositor = null;
      compositor.dispose();
    };
    // `layoutKey` and `visKey` stand for `layout` and `visibility`, new objects on each render
  }, [game, layoutKey, snaps, visKey, video.orientation, t, fmt, session]);

  // the cover as it will go before the recording
  const drawCoverPreview = useCallback(
    (canvas: HTMLCanvasElement) =>
      drawCoverStill(canvas, {
        game,
        layout,
        snaps,
        visibility,
        options: { orientation: video.orientation },
        plan: session.plan,
        t,
        fmt,
        cover: coverArt,
      }),
    // `layoutKey` and `visKey` stand for `layout` and `visibility`, new objects on each render
    [game, layoutKey, snaps, visKey, video.orientation, session, t, fmt, coverArt],
  );

  // the camera picture's source
  useEffect(() => {
    const el = camRef.current;
    setCamReady(false);
    if (!el || !camTrack) return;
    el.srcObject = new MediaStream([camTrack]);
    let live = true;
    void el.play().catch(() => undefined);
    // wait for the camera's first real frame: a recording that starts before it runs slow
    const ready = () => live && setCamReady(true);
    if (typeof el.requestVideoFrameCallback === "function") el.requestVideoFrameCallback(ready);
    else (el as HTMLVideoElement).addEventListener("loadeddata", ready, { once: true });
    return () => {
      live = false;
      el.srcObject = null;
    };
  }, [camTrack]);

  // the space left: the recording stops before it no longer fits
  useEffect(() => {
    let on = true;
    void api.videos
      .list(game.id)
      .then((list) => {
        const free = Math.max(0, list.quota - list.usage);
        if (on) setSpace({ free, limit: Math.min(MAX_BYTES, list.max_size, free) });
      })
      .catch(() => on && setSpace(null));
    return () => {
      on = false;
    };
  }, [game.id]);

  // one second of canvas and microphone before Record is offered
  useEffect(() => {
    if (!micTrack || (camTrack && !camReady)) return;
    let on = true;
    setTest("running");
    const id = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      void testRecording(canvas, micTrack).then((ok) => on && setTest(ok ? "ok" : "failed"));
    }, 300);
    return () => {
      on = false;
      clearTimeout(id);
    };
  }, [micTrack, camTrack, camReady]);

  const stop = useCallback(
    (reason?: StopReason) => {
      if (!loop.current.recording) return;
      session.stop(performance.now());
      setStage("finishing");
      if (reason) setNotice(reason);
    },
    [session],
  );
  const stopRef = useRef(stop);
  stopRef.current = stop;

  // what `finish` puts before the recording: the cover chosen in the set up, if any
  const coverJob = useRef<{ choice: CoverChoice; args: CompositorArgs | null }>({
    choice: cover,
    args: null,
  });
  coverJob.current = {
    choice: cover,
    args:
      cover.kind !== "none" && coverArt
        ? {
            game,
            layout,
            snaps,
            visibility,
            options: { orientation: video.orientation },
            plan: session.plan,
            t,
            fmt,
            cover: coverArt,
          }
        : null,
  };
  const coverAbort = useRef<AbortController | null>(null);

  /**
   * The recording with the cover before it (F4.15): the cover is never on screen while
   * recording, so the voice and the replay are never under it. A cover that cannot be added
   * leaves the recording as it is, without one.
   */
  const addCover = useCallback(async (blob: Blob): Promise<{ blob: Blob; cover: CoverChoice }> => {
    const { choice, args } = coverJob.current;
    if (!args) return { blob, cover: { kind: "none" } };
    const abort = new AbortController();
    coverAbort.current = abort;
    setCoverProgress(0);
    try {
      const { prependCover } = await import("../domino/video/rewriteCover");
      const out = await prependCover(blob, args, setCoverProgress, abort.signal);
      return { blob: out.blob, cover: choice };
    } catch (e) {
      if (abort.signal.aborted) throw e;
      console.error("commentary cover", e);
      setNotice("noCover");
      return { blob, cover: { kind: "none" } };
    } finally {
      coverAbort.current = null;
      setCoverProgress(null);
    }
  }, []);

  const finish = useCallback(() => {
    const l = loop.current;
    const rec = l.recording;
    if (!rec || l.finishing) return;
    l.finishing = true;
    const recorded = session.elapsed(performance.now());
    const range = session.range;
    const hasCamera = live.current.camera;
    rec
      .finish()
      .then(addCover)
      .then(({ blob, cover: used }) => {
        if (cancelled.current) return;
        const duration = recorded + (used.kind === "none" ? 0 : TITLE_SECONDS);
        setResult({
          blob,
          url: URL.createObjectURL(blob),
          duration,
          range,
          hasCamera,
          cover: coverMeta(used),
        });
        setStage("preview");
      })
      .catch((e) => {
        console.error("commentary", e);
        setNotice("failed");
        session.reset();
        setStage("setup");
      })
      .finally(() => {
        l.recording = null;
        l.finishing = false;
        release.current?.();
        release.current = null;
      });
  }, [session, addCover]);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const pipNow = (): PipRect => {
    const v = live.current.video;
    const r = pipRect(FRAME[v.orientation], v.pip_shape, v.pip_size, v.pip_corner);
    const d = loop.current.drag;
    return d ? { ...r, x: d.x, y: d.y } : r;
  };

  // the draw loop: 30 fps from requestAnimationFrame, for as long as the view is open
  useEffect(() => {
    let raf = 0;
    const frame = (now: number) => {
      const l = loop.current;
      const p = live.current;
      if (now - l.lastDraw < 1000 / FPS - 2) return;
      l.lastDraw = now;
      const out = canvasRef.current?.getContext("2d");
      const comp = l.compositor;
      if (!out || !comp || !l.scene || !l.prev) return;
      const sceneCtx = l.scene.getContext("2d")!;
      session.update({ timeline: p.timeline, options: p.options });
      const state = { clock: p.clock.now(), paused: !p.clock.playing, reveal: p.reveal };
      const spec = session.frame(now, state);

      // a jump: keep the last frame, to fade from it once the new one is ready
      if (p.clock.version !== l.version || p.reveal !== l.reveal) {
        l.version = p.clock.version;
        l.reveal = p.reveal;
        const prevCtx = l.prev.getContext("2d")!;
        prevCtx.clearRect(0, 0, l.prev.width, l.prev.height);
        prevCtx.drawImage(l.scene, 0, 0);
        l.fadePending = true;
      }
      const prepare = (s: FrameSpec) => {
        l.preparing = true;
        void comp
          .prepare(s)
          .catch((e) => console.error("commentary frame", e))
          .finally(() => {
            if (l.compositor === comp) l.preparing = false;
          });
      };
      if (comp.ready(spec)) {
        if (l.fadePending) {
          l.fadePending = false;
          l.jumpAt = now;
        }
        comp.draw(sceneCtx, spec);
      } else if (!l.preparing) prepare(spec);
      // else: the last frame stays on screen (and in the file) until the new one is made

      out.globalAlpha = 1;
      out.drawImage(l.scene, 0, 0);
      if (l.jumpAt !== null) {
        const a = jumpFade(now - l.jumpAt);
        if (a > 0) {
          out.globalAlpha = a;
          out.drawImage(l.prev, 0, 0);
          out.globalAlpha = 1;
        } else l.jumpAt = null;
      }
      const cam = camRef.current;
      if (p.camera && cam && cam.videoWidth) {
        drawPip(out, cam, { w: cam.videoWidth, h: cam.videoHeight }, pipNow(), p.video.pip_shape);
      }

      if (l.recording && !l.finishing) {
        const reason = session.limit(now, l.recording.bytes(), p.space?.limit ?? MAX_BYTES);
        if (reason) stopRef.current(reason);
        if (session.phase(now) === "done") finishRef.current();
      }

      // the pictures around the current position, made while there is time
      if (!l.preparing && comp.ready(spec)) {
        const next = session.neighbours(spec.position, state).find((s) => !comp.ready(s));
        if (next) prepare(next);
      }
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      try {
        frame(now);
      } catch (e) {
        console.error("commentary loop", e);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // reads everything through refs
  }, [session]);

  // the elapsed time on screen
  useEffect(() => {
    if (stage !== "recording" && stage !== "finishing") return;
    const id = setInterval(() => setElapsed(session.elapsed(performance.now())), 250);
    return () => clearInterval(id);
  }, [stage, session]);

  // a hidden tab freezes the picture: say so on return
  useEffect(() => {
    const onChange = () => {
      const l = loop.current;
      if (document.hidden) {
        if (l.recording) l.wasHidden = true;
      } else if (l.wasHidden) {
        l.wasHidden = false;
        setNotice("hidden");
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // closing the view (or leaving the page) drops a recording in progress
  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
      coverAbort.current?.abort();
      void loop.current.recording?.cancel();
      loop.current.recording = null;
      release.current?.();
    };
  }, []);

  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );

  const set = (patch: Partial<VideoSettings>) => setVideo({ ...video, ...patch });
  // no cover is remembered (title_card); a picture is not
  const changeCover = (next: CoverChoice) => {
    setCover(next);
    if ((next.kind !== "none") !== video.title_card) set({ title_card: next.kind !== "none" });
  };

  const record = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !micTrack) return;
    setNotice(null);
    setStage("countdown");
    for (let k = 3; k > 0; k--) {
      setCount(k);
      await sleep(1000);
      if (cancelled.current) return;
    }
    // the replay waits, paused, on the start position
    const c = live.current.clock;
    c.goTo(c.frame.position);
    try {
      const rec = await startRecording(canvas, micTrack);
      if (cancelled.current) {
        void rec.cancel();
        return;
      }
      loop.current.recording = rec;
      rec.failed.catch((e) => {
        console.error("commentary encoder", e);
        if (loop.current.recording !== rec) return;
        setNotice("failed");
        stopRef.current();
      });
      session.start(performance.now());
      setElapsed(0);
      setStage("recording");
      // the keys go to the replay, not to a button: no key stops the recording
      rootRef.current?.focus();
      release.current = await keepAwake();
    } catch (e) {
      console.error("commentary", e);
      setNotice("failed");
      setStage("setup");
    }
  };

  const onStop = (e: PressEvent) => {
    // a pointer stops at once; a key (or a screen reader) asks first
    if (e.pointerType === "keyboard" || e.pointerType === "virtual") setConfirmStop(true);
    else stop();
  };

  const retake = () => {
    setResult(null);
    session.reset();
    setNotice(null);
    setStage("setup");
  };

  // dragging the camera picture to a corner (F4.9)
  const size = FRAME[video.orientation];
  const canDrag = stage === "setup" && !!camTrack;
  const toFrame = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * size.w) / r.width,
      y: ((e.clientY - r.top) * size.h) / r.height,
    };
  };
  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!canDrag) return;
    const pt = toFrame(e);
    const r = pipNow();
    if (!inRect(r, pt.x, pt.y)) return;
    loop.current.drag = { x: r.x, y: r.y, dx: pt.x - r.x, dy: pt.y - r.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = loop.current.drag;
    if (!d) return;
    const pt = toFrame(e);
    d.x = pt.x - d.dx;
    d.y = pt.y - d.dy;
  };
  const onPointerUp = () => {
    const d = loop.current.drag;
    if (!d) return;
    const r = pipNow();
    loop.current.drag = null;
    set({ pip_corner: nearestCorner(size, r.x + r.w / 2, r.y + r.h / 2) });
  };

  const cameras = devices.filter((d) => d.kind === "videoinput");
  const mics = devices.filter((d) => d.kind === "audioinput");
  const deviceOptions = (list: MediaDeviceInfo[], kind: "camera" | "microphone") =>
    list.map((d, i) => ({
      value: d.deviceId,
      label:
        d.label ||
        (kind === "camera"
          ? t("game.video.studio.cameraN", { n: i + 1 })
          : t("game.video.studio.microphoneN", { n: i + 1 })),
    }));
  const fitSeconds = space ? Math.min(MAX_SECONDS, space.free / BYTES_PER_SECOND) : MAX_SECONDS;
  const full = space !== null && space.limit < 8 * 1024 * 1024;
  const canRecord =
    stage === "setup" &&
    !!micTrack &&
    test === "ok" &&
    (!camTrack || camReady) &&
    !full &&
    coverReady;

  const status = media.asking
    ? t("game.video.studio.asking")
    : media.error.mic
      ? null
      : test === "running"
        ? t("game.video.studio.testing")
        : test === "failed"
          ? null
          : t("game.video.studio.ready");

  const portrait = video.orientation === "portrait";
  const recording = stage === "recording" || stage === "countdown" || stage === "finishing";

  return (
    <div ref={rootRef} tabIndex={-1} className="studio flex flex-col gap-3 outline-none">
      <div className={portrait ? "relative mx-auto h-[70vh] max-h-[960px]" : "relative w-full"}>
        <canvas
          ref={canvasRef}
          className={`${portrait ? "h-full w-auto" : "h-auto w-full"} rounded-lg bg-black ring-1 ring-secondary ${
            canDrag ? "cursor-grab touch-none active:cursor-grabbing" : ""
          }`}
          aria-label={t("game.video.studio.canvas")}
          role="img"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
        {(stage === "recording" || stage === "finishing") && (
          // on screen only: never drawn into the file
          <div
            className={`pointer-events-none absolute ${portrait ? "bottom-3" : "top-3"} left-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-sm font-semibold text-white tabular-nums`}
          >
            <Circle className="size-3 animate-pulse fill-red-500 text-red-500" aria-hidden="true" />
            {t("game.video.studio.rec")}{" "}
            {t("game.video.studio.elapsed", {
              elapsed: formatLength(elapsed),
              left: formatLength(MAX_SECONDS - elapsed),
            })}
          </div>
        )}
        {stage === "countdown" && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            aria-live="assertive"
          >
            <span className="rounded-full bg-black/60 px-10 py-4 text-[6rem] leading-none font-bold text-white tabular-nums">
              {count}
            </span>
          </div>
        )}
      </div>

      {notice && (
        <Notice tone={notice === "failed" ? "error" : undefined}>
          {t(`game.video.studio.notice.${notice}`)}
        </Notice>
      )}

      {recording ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            color="primary-destructive"
            size="md"
            iconLeading={Square}
            isDisabled={stage !== "recording"}
            onPress={onStop}
          >
            {t("game.video.studio.stop")}
          </Button>
          <p className="flex-1 text-sm text-tertiary" aria-live="polite">
            {stage === "countdown"
              ? t("game.video.studio.countdown", { count })
              : stage === "finishing"
                ? coverProgress !== null
                  ? t("game.video.studio.addingCover", { percent: Math.round(coverProgress * 100) })
                  : t("game.video.studio.finishing")
                : t("game.video.studio.recordingHelp")}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-tertiary">{t("game.video.studio.intro")}</p>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <Choice
                label={t("game.video.studio.source")}
                value={video.camera ? "camera" : "mic"}
                options={["camera", "mic"]}
                text={(v) =>
                  v === "camera"
                    ? t("game.video.studio.cameraAndMic")
                    : t("game.video.studio.micOnly")
                }
                onChange={(v) => set({ camera: v === "camera" })}
              />
              {media.error.camera && video.camera && (
                <Notice>{t("game.video.studio.cameraDenied")}</Notice>
              )}
              {media.error.mic && <Notice tone="error">{t("game.video.studio.micDenied")}</Notice>}
              {video.camera && cameras.length > 0 && (
                <NativeSelect
                  label={t("game.video.studio.camera")}
                  value={camTrack?.getSettings().deviceId ?? cameraId}
                  onChange={(e) => {
                    setCameraId(e.target.value);
                    globalThis.localStorage?.setItem(CAMERA_KEY, e.target.value);
                  }}
                  options={deviceOptions(cameras, "camera")}
                />
              )}
              {mics.length > 0 && (
                <NativeSelect
                  label={t("game.video.studio.microphone")}
                  value={micTrack?.getSettings().deviceId ?? micId}
                  onChange={(e) => {
                    setMicId(e.target.value);
                    globalThis.localStorage?.setItem(MIC_KEY, e.target.value);
                  }}
                  options={deviceOptions(mics, "microphone")}
                />
              )}
              {micTrack && <MicMeter track={micTrack} label={t("game.video.studio.level")} />}
            </div>

            <div className="flex flex-col gap-3">
              {camTrack && (
                <>
                  <div className="flex flex-wrap gap-3">
                    <Choice
                      label={t("game.video.studio.shape")}
                      value={video.pip_shape}
                      options={SHAPES}
                      text={(v) => t(`game.video.studio.shapes.${v}`)}
                      onChange={(pip_shape) => set({ pip_shape })}
                    />
                    <Choice
                      label={t("game.video.studio.size")}
                      value={video.pip_size}
                      options={SIZES}
                      text={(v) => t(`game.video.studio.sizes.${v}`)}
                      onChange={(pip_size) => set({ pip_size })}
                    />
                  </div>
                  <NativeSelect
                    label={t("game.video.studio.corner")}
                    value={video.pip_corner}
                    onChange={(e) => set({ pip_corner: e.target.value as PipCorner })}
                    options={CORNERS.map((c) => ({
                      value: c,
                      label: t(`game.video.studio.corners.${c}`),
                    }))}
                    hint={t("game.video.studio.dragHint")}
                  />
                </>
              )}
              <Choice
                label={t("game.video.orientation")}
                value={video.orientation}
                options={ORIENTATIONS}
                text={(v) => t(`game.video.${v}`)}
                onChange={(orientation) => set({ orientation })}
              />
            </div>
          </div>

          <CoverPicker
            choice={cover}
            onChange={changeCover}
            orientation={video.orientation}
            drawPreview={drawCoverPreview}
            previewKey={drawCoverPreview}
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Checkbox
              label={t("game.video.endCard")}
              isSelected={video.end_card}
              onChange={(end_card) => set({ end_card })}
            />
            <Checkbox
              label={t("game.video.captions")}
              isSelected={video.captions}
              onChange={(captions) => set({ captions })}
            />
            <Checkbox
              label={t("game.video.countdown")}
              isSelected={video.countdown}
              onChange={(countdown) => set({ countdown })}
            />
            <Checkbox
              label={t("game.video.studio.pauseMark")}
              isSelected={video.pause_mark}
              onChange={(pause_mark) => set({ pause_mark })}
            />
          </div>

          <div className="flex flex-col gap-1 text-xs text-tertiary">
            <span>
              {t("game.video.studio.startAt", { position: clock.frame.position, total: n })}
            </span>
            {space && (
              <span>
                {full
                  ? t("game.video.studio.full")
                  : t("game.video.studio.space", {
                      free: fmt.size(space.free),
                      length: formatLength(fitSeconds),
                    })}
              </span>
            )}
            <span>{t("game.video.studio.keepVisible")}</span>
          </div>

          {test === "failed" && micTrack && (
            <Notice tone="error">{t("game.video.studio.testFailed")}</Notice>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              color="primary"
              size="md"
              iconLeading={camTrack ? VideoIcon : Mic}
              isDisabled={!canRecord}
              onPress={() => void record()}
            >
              {t("game.video.studio.record")}
            </Button>
            <Button color="secondary" size="md" onPress={onClose}>
              {t("common.close")}
            </Button>
            {status && (
              <span className="text-sm text-tertiary" aria-live="polite">
                {status}
              </span>
            )}
          </div>
        </div>
      )}

      <video ref={camRef} className="hidden" muted playsInline />

      <ConfirmDialog
        question={
          confirmStop
            ? {
                title: t("game.video.studio.stopTitle"),
                message: t("game.video.studio.stopMessage"),
                confirm: t("game.video.studio.stop"),
                icon: Square,
              }
            : null
        }
        onClose={() => setConfirmStop(false)}
        onConfirm={() => stop()}
      />

      <RecordingPreview
        result={stage === "preview" ? result : null}
        game={game}
        orientation={video.orientation}
        onRetake={retake}
        onDone={onClose}
        onSaved={() => {
          onSaved();
          // saved: nothing is lost if the page is left now
          onBusy(false);
        }}
      />
    </div>
  );
}
