/**
 * Export the replay as an MP4 (F4.1–F4.6): choose the moves, the format and what goes on
 * screen, then watch the progress, then preview and download. The work is done in the
 * browser by domino/video/exportVideo.ts, loaded on demand.
 */
import { Clapperboard, Download, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { api } from "../api/client";
import type {
  Game,
  Language,
  LayoutSettings,
  Orientation,
  ReplaySettings,
  VideoSettings,
} from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { download } from "../domino/export";
import { buildTimeline } from "../domino/playback";
import { type CoverChoice, coverMeta, initialCover } from "../domino/video/cover";
import { type VideoOptions, clampRange, planVideo } from "../domino/video/plan";
import { savePoster } from "../domino/video/poster";
import { videoSettings } from "../domino/video/settings";
import type { Visibility } from "../domino/visibility";
import { useFormat } from "../i18n/format";
import { AppModal } from "./AppModal";
import { CoverPicker, useCoverArt } from "./CoverPicker";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  game: Game;
  layout: LayoutSettings;
  /** the saved hand visibility: hidden hands stay hidden in the file */
  visibility: Visibility;
  replay: ReplaySettings;
  /** a video was saved to the game: the list reloads */
  onSaved: () => void;
}

type Stage = "options" | "running" | "done" | "uploading" | "saved" | "error";
const ORIENTATIONS: Orientation[] = ["landscape", "portrait"];

/** 75 s → "1:15" */
export const formatLength = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** A bar for 0..1 of a job (making or saving a video). */
export function ProgressBar({ value }: { value: number }) {
  return (
    <div
      className="h-2 overflow-hidden rounded-full bg-quaternary"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div
        className="h-full rounded-full bg-brand-solid transition-[width]"
        style={{ width: `${value * 100}%` }}
      />
    </div>
  );
}

export function VideoExportDialog({
  isOpen,
  onClose,
  game,
  layout,
  visibility,
  replay,
  onSaved,
}: Props) {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const { user, setVideo } = useAuth();
  const video = videoSettings(user?.video);
  const n = game.moves.length;
  // a game shared read-only: the video goes to the device only
  const canSave = game.access !== "view";

  const [range, setRange] = useState<[number, number]>([0, n]);
  const [stage, setStage] = useState<Stage>("options");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null);
  const [title, setTitle] = useState("");
  const [uploadError, setUploadError] = useState<unknown>(null);
  const abort = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [cover, setCover] = useState<CoverChoice>(() => initialCover(video.title_card));
  const coverOn = useRef(video.title_card);
  coverOn.current = video.title_card;
  const { art: coverArt, ready: coverReady } = useCoverArt(cover, user, game.authors);

  // a fresh dialog shows the whole hand, with a new generated cover (or none)
  useEffect(() => {
    if (isOpen) {
      setRange([0, n]);
      setStage("options");
      setProgress(0);
      setCover(initialCover(coverOn.current));
    }
  }, [isOpen, n]);

  const options: VideoOptions = useMemo(
    () => ({
      orientation: video.orientation,
      range: clampRange(range, n),
      titleCard: cover.kind !== "none",
      endCard: video.end_card,
      captions: video.captions,
      countdown: video.countdown,
    }),
    [video.orientation, cover.kind, video.end_card, video.captions, video.countdown, range, n],
  );
  const timeline = useMemo(() => buildTimeline(game.moves, replay), [game.moves, replay]);
  const plan = useMemo(() => planVideo(timeline, n, options), [timeline, n, options]);

  const args = useMemo(
    () => ({ game, layout, visibility, replay, options, t, fmt, cover: coverArt }),
    [game, layout, visibility, replay, options, t, fmt, coverArt],
  );

  // the cover as the video shows it: its first frame
  const drawCoverPreview = useCallback(
    (canvas: HTMLCanvasElement) =>
      import("../domino/video/exportVideo").then((m) => m.drawStill(canvas, args, 0)),
    [args],
  );

  // the first frame of the table, redrawn when a choice changes
  useEffect(() => {
    if (!isOpen || stage !== "options") return;
    let live = true;
    const id = setTimeout(() => {
      void import("../domino/video/exportVideo")
        .then((m) => {
          if (live && preview.current) return m.drawStill(preview.current, args, plan.title);
        })
        .catch((e) => console.error("video preview", e));
    }, 150);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [isOpen, stage, args, plan.title]);

  // the object URL lives as long as the result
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

  const close = () => {
    abort.current?.abort();
    abort.current = null;
    if (stage === "uploading") {
      // Cancel stops the upload; the video stays here, to save or download
      setStage("done");
      return;
    }
    setResult(null);
    onClose();
  };

  const start = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setStage("running");
    setProgress(0);
    try {
      const { exportVideo } = await import("../domino/video/exportVideo");
      const blob = await exportVideo(args, setProgress, controller.signal);
      setResult({ blob, url: URL.createObjectURL(blob) });
      const [from, to] = options.range;
      setTitle(
        from === 0 && to === n
          ? game.title
          : t("game.video.defaultTitle", { title: game.title, from, to }),
      );
      setUploadError(null);
      setStage("done");
    } catch (e) {
      if (isAbort(e)) return;
      console.error("video export", e);
      setStage("error");
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  };

  const slug = game.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "game";
  const filename = `${slug}-moves-${plan.from}-${plan.to}.mp4`;

  const save = async () => {
    if (!result || !title.trim()) return;
    const controller = new AbortController();
    abort.current = controller;
    setStage("uploading");
    setProgress(0);
    setUploadError(null);
    try {
      const saved = await api.videos.upload(
        game.id,
        {
          kind: "export",
          title: title.trim(),
          range_from: plan.from,
          range_to: plan.to,
          language: i18n.language as Language,
          ...coverMeta(cover),
        },
        result.blob,
        setProgress,
        controller.signal,
      );
      // a still for the cards of Explore and profiles (F8.11)
      await savePoster(saved.id, result.blob);
      setStage("saved");
      onSaved();
    } catch (e) {
      if (isAbort(e)) return;
      setUploadError(e);
      setStage("done");
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  };

  const submit = () => {
    if (stage === "done") {
      if (canSave) void save();
      else if (result) download(result.blob, filename);
    } else if (stage === "saved") close();
    else if (stage === "options" || stage === "error") void start();
  };

  const submitLabel = {
    options: t("game.video.start"),
    error: t("game.video.start"),
    running: t("game.video.start"),
    done: canSave ? t("game.video.save") : t("game.video.download"),
    uploading: t("game.video.save"),
    saved: t("common.close"),
  }[stage];

  const progressBar = <ProgressBar value={progress} />;

  const numberField = (label: string, value: number, onChange: (v: number) => void) => (
    <label className="flex flex-1 flex-col gap-1 text-sm text-secondary">
      <span>{label}</span>
      <input
        className="field"
        type="number"
        min={0}
        max={n}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );

  return (
    <AppModal
      isOpen={isOpen}
      onClose={close}
      wide
      icon={Clapperboard}
      title={t("game.video.exportTitle")}
      description={t("game.video.exportDescription")}
      submitLabel={submitLabel}
      submitDisabled={
        stage === "running" ||
        stage === "uploading" ||
        ((stage === "options" || stage === "error") && !coverReady) ||
        (stage === "done" && canSave && !title.trim())
      }
      cancelLabel={stage === "done" ? t("common.close") : undefined}
      hideCancel={stage === "saved"}
      error={stage === "done" ? uploadError : undefined}
      onSubmit={submit}
    >
      {stage === "options" || stage === "error" ? (
        <>
          {stage === "error" && (
            <p className="text-sm text-error-primary" role="alert">
              {t("game.video.failed")}
            </p>
          )}
          <div className="flex gap-3">
            {numberField(t("game.video.from"), range[0], (v) => setRange([v, range[1]]))}
            {numberField(t("game.video.to"), range[1], (v) => setRange([range[0], v]))}
          </div>
          <p className="-mt-2 text-xs text-tertiary">{t("game.video.rangeHelp")}</p>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-secondary">
              {t("game.video.orientation")}
            </span>
            <div className="seg" role="radiogroup" aria-label={t("game.video.orientation")}>
              {ORIENTATIONS.map((o) => (
                <button
                  key={o}
                  type="button"
                  role="radio"
                  aria-checked={video.orientation === o}
                  className={video.orientation === o ? "on" : ""}
                  onClick={() => set({ orientation: o })}
                >
                  {t(`game.video.${o}`)}
                </button>
              ))}
            </div>
          </div>

          <CoverPicker
            choice={cover}
            onChange={changeCover}
            orientation={video.orientation}
            drawPreview={drawCoverPreview}
            previewKey={args}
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
          </div>

          <div className="flex flex-col gap-1 text-xs text-tertiary">
            <span>
              {t(replay.uniform ? "game.video.paceUniform" : "game.video.paceThinking", {
                speed: fmt.number(replay.speed),
              })}
            </span>
            <span className="font-semibold text-secondary">
              {t("game.video.length", { length: formatLength(plan.duration) })}
            </span>
          </div>

          <figure className="flex flex-col gap-1">
            <canvas
              ref={preview}
              className={
                video.orientation === "portrait"
                  ? "mx-auto aspect-[9/16] max-h-80 rounded-lg ring-1 ring-secondary"
                  : "aspect-video w-full rounded-lg ring-1 ring-secondary"
              }
            />
            <figcaption className="text-xs text-tertiary">{t("game.video.preview")}</figcaption>
          </figure>
        </>
      ) : stage === "running" ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <span className="text-sm text-secondary">
            {t("game.video.exporting", {
              percent: fmt.percent(progress),
            })}
          </span>
          {progressBar}
          <p className="text-xs text-tertiary">{t("game.video.exportingHelp")}</p>
        </div>
      ) : stage === "uploading" ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <span className="flex items-center gap-2 text-sm text-secondary">
            <Upload className="size-4" />
            {t("game.video.uploading", { percent: fmt.percent(progress) })}
          </span>
          {progressBar}
        </div>
      ) : stage === "saved" ? (
        <p className="text-sm text-secondary" role="status">
          {t("game.video.saved", { title: title.trim() })}
        </p>
      ) : (
        result && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-secondary">
              {t("game.video.done")}{" "}
              <span className="text-tertiary">
                {t("game.video.fileInfo", {
                  size: fmt.size(result.blob.size),
                  length: formatLength(plan.duration),
                })}
              </span>
            </p>
            <video
              src={result.url}
              controls
              playsInline
              className={
                video.orientation === "portrait"
                  ? "mx-auto max-h-96 rounded-lg"
                  : "w-full rounded-lg"
              }
            />
            {canSave ? (
              <>
                <Input
                  label={t("game.video.titleLabel")}
                  value={title}
                  onChange={setTitle}
                  maxLength={200}
                  hint={t("game.video.saveHelp")}
                />
                <Button
                  color="link-color"
                  size="sm"
                  className="self-start"
                  iconLeading={Download}
                  onPress={() => download(result.blob, filename)}
                >
                  {t("game.video.downloadCopy")}
                </Button>
              </>
            ) : (
              <p className="text-xs text-tertiary">{t("game.video.viewOnlyHelp")}</p>
            )}
          </div>
        )
      )}
    </AppModal>
  );
}
