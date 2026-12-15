/**
 * After a commentary (F4.10): watch the file, give it a title, then save it to the game
 * (`kind: "commentary"`), download a copy, or record again. Closing asks before it discards a
 * recording that is not saved.
 */
import { Download, RotateCcw, Trash2, Upload, Video as VideoIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { api } from "../api/client";
import { savePoster } from "../domino/video/poster";
import type { Game, Language, Orientation, VideoMeta } from "../api/types";
import { download } from "../domino/export";
import { useFormat } from "../i18n/format";
import { AppModal, ConfirmDialog } from "./AppModal";
import { ProgressBar, formatLength, isAbort } from "./VideoExportDialog";

export interface RecordingResult {
  blob: Blob;
  url: string;
  /** seconds, from the media clock */
  duration: number;
  /** the lowest and highest positions shown */
  range: [number, number];
  hasCamera: boolean;
  /** the cover put before the recording (F4.15); none when it could not be added */
  cover: Pick<VideoMeta, "cover" | "cover_background">;
}

interface Props {
  /** null: the dialog is closed */
  result: RecordingResult | null;
  game: Game;
  orientation: Orientation;
  onRetake: () => void;
  /** closed after a save, or discarded */
  onDone: () => void;
  onSaved: () => void;
}

type Stage = "idle" | "uploading" | "saved";

export function RecordingPreview({ result, game, orientation, onRetake, onDone, onSaved }: Props) {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const [stage, setStage] = useState<Stage>("idle");
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // a game shared read-only: the recording goes to the device only
  const canSave = game.access !== "view";
  const abort = useRef<AbortController | null>(null);
  // keep the last result on screen while the dialog fades out
  const last = useRef(result);
  if (result) last.current = result;
  const shown = result ?? last.current;

  useEffect(() => {
    if (!result) return;
    setStage("idle");
    setTitle(t("game.video.studio.defaultTitle", { title: game.title }));
    setError(null);
    setProgress(0);
  }, [result, game.title, t]);

  useEffect(() => () => abort.current?.abort(), []);

  const save = async () => {
    if (!shown || !title.trim()) return;
    const controller = new AbortController();
    abort.current = controller;
    setStage("uploading");
    setProgress(0);
    setError(null);
    try {
      const saved = await api.videos.upload(
        game.id,
        {
          kind: "commentary",
          title: title.trim(),
          range_from: shown.range[0],
          range_to: shown.range[1],
          has_camera: shown.hasCamera,
          language: i18n.language as Language,
          ...shown.cover,
        },
        shown.blob,
        setProgress,
        controller.signal,
      );
      // a still for the cards of Explore and profiles (F8.11)
      await savePoster(saved.id, shown.blob);
      setStage("saved");
      onSaved();
    } catch (e) {
      if (!isAbort(e)) setError(e);
      setStage("idle");
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  };

  const close = () => {
    if (stage === "uploading") {
      // Cancel stops the upload; the recording stays here
      abort.current?.abort();
      return;
    }
    if (stage === "saved") onDone();
    else setConfirmDiscard(true);
  };

  const slug = game.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "game";

  return (
    <>
      <AppModal
        isOpen={result !== null && !confirmDiscard}
        onClose={close}
        wide
        icon={VideoIcon}
        title={t("game.video.studio.previewTitle")}
        description={t("game.video.studio.previewDescription")}
        submitLabel={
          stage === "saved"
            ? t("common.close")
            : canSave
              ? t("game.video.save")
              : t("game.video.download")
        }
        submitDisabled={stage === "uploading" || (stage === "idle" && canSave && !title.trim())}
        cancelLabel={stage === "uploading" ? t("common.cancel") : t("game.video.studio.discard")}
        hideCancel={stage === "saved"}
        error={stage === "idle" ? error : undefined}
        onSubmit={() => {
          if (stage === "saved") onDone();
          else if (canSave) void save();
          else if (shown) download(shown.blob, `${slug}-commentary.mp4`);
        }}
      >
        {stage === "saved" ? (
          <p className="text-sm text-secondary" role="status">
            {t("game.video.saved", { title: title.trim() })}
          </p>
        ) : stage === "uploading" ? (
          <div className="flex flex-col gap-2" aria-live="polite">
            <span className="flex items-center gap-2 text-sm text-secondary">
              <Upload className="size-4" />
              {t("game.video.uploading", { percent: fmt.percent(progress) })}
            </span>
            <ProgressBar value={progress} />
          </div>
        ) : (
          shown && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-tertiary">
                {t("game.video.fileInfo", {
                  size: fmt.size(shown.blob.size),
                  length: formatLength(shown.duration),
                })}
              </p>
              <video
                src={shown.url}
                controls
                playsInline
                className={
                  orientation === "portrait" ? "mx-auto max-h-96 rounded-lg" : "w-full rounded-lg"
                }
              />
              {canSave ? (
                <Input
                  label={t("game.video.titleLabel")}
                  value={title}
                  onChange={setTitle}
                  maxLength={200}
                  hint={t("game.video.saveHelp")}
                />
              ) : (
                <p className="text-xs text-tertiary">{t("game.video.viewOnlyHelp")}</p>
              )}
              <div className="flex flex-wrap gap-3">
                {canSave && (
                  <Button
                    color="link-color"
                    size="sm"
                    iconLeading={Download}
                    onPress={() => download(shown.blob, `${slug}-commentary.mp4`)}
                  >
                    {t("game.video.downloadCopy")}
                  </Button>
                )}
                <Button color="link-color" size="sm" iconLeading={RotateCcw} onPress={onRetake}>
                  {t("game.video.studio.retake")}
                </Button>
              </div>
            </div>
          )
        )}
      </AppModal>
      <ConfirmDialog
        question={
          confirmDiscard
            ? {
                title: t("game.video.studio.discardTitle"),
                message: t("game.video.studio.discardMessage"),
                confirm: t("game.video.studio.discard"),
                icon: Trash2,
              }
            : null
        }
        onClose={() => setConfirmDiscard(false)}
        onConfirm={onDone}
      />
    </>
  );
}
