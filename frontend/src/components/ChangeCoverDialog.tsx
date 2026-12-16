/**
 * Change the cover of a saved video (F4.18): pick a new one, then the browser downloads the
 * video, makes its first 3 s again with the new cover (domino/video/rewriteCover.ts, loaded
 * on demand), and replaces the file and the poster on the server. The rest of the video and
 * its sound are kept as they are.
 */
import { ImageIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import type { Game, Video } from "../api/types";
import { displayLayout } from "../domino/layout";
import { snapshots } from "../domino/timeline";
import { exportSupport } from "../domino/video/capabilities";
import { type CoverChoice, coverMeta, pickBackground } from "../domino/video/cover";
import { savePoster } from "../domino/video/poster";
import { preset } from "../domino/visibility";
import i18n from "../i18n";
import { formatters, useFormat } from "../i18n/format";
import { AppModal } from "./AppModal";
import { CoverPicker, useCoverArt } from "./CoverPicker";
import { ProgressBar, isAbort } from "./VideoExportDialog";

type Stage = "choose" | "download" | "make" | "save" | "done";

/** The file, with progress when the server says how large it is. */
async function fetchVideo(
  url: string,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const r = await fetch(url, { credentials: "same-origin", signal, cache: "no-store" });
  if (!r.ok || !r.body) throw new Error(`download failed: ${r.status}`);
  const total = Number(r.headers.get("content-length")) || 0;
  const reader = r.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    if (total) onProgress(loaded / total);
  }
  return new Blob(parts as BlobPart[], { type: "video/mp4" });
}

/** Whether `video` can get a new cover here: it has one, and the caller is one of its owners. */
export const canChangeCover = (video: Video) => video.access !== "view" && video.cover !== "none";

export function ChangeCoverDialog({
  video,
  onClose,
  onChanged,
}: {
  /** null: closed */
  video: Video | null;
  onClose: () => void;
  onChanged: (video: Video) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const last = useRef(video);
  if (video) last.current = video;
  const shown = video ?? last.current;

  const [game, setGame] = useState<Game | null>(null);
  const [support, setSupport] = useState<"checking" | "ok" | "noWebCodecs" | "noH264">("checking");
  const [choice, setChoice] = useState<CoverChoice>({ kind: "none" });
  const [stage, setStage] = useState<Stage>("choose");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const abort = useRef<AbortController | null>(null);

  // a fresh dialog: the game for the cover's text, and a new cover of the same kind
  const videoId = video?.id;
  useEffect(() => {
    if (!video) return;
    setStage("choose");
    setProgress(0);
    setError(null);
    setGame(null);
    setChoice(
      video.cover === "upload"
        ? { kind: "upload", image: null }
        : { kind: "generated", background: pickBackground(video.cover_background) },
    );
    let live = true;
    api.games
      .get(video.game_id)
      .then((g) => live && setGame(g))
      .catch((e) => live && setError(e));
    void exportSupport().then((s) => live && setSupport(s.ok ? "ok" : s.reason));
    return () => {
      live = false;
    };
    // a new dialog for each video, not for each change of the video object (the list
    // reloads it after a change)
  }, [videoId]);

  useEffect(() => () => abort.current?.abort(), []);

  const author = shown?.owner ?? null;
  const { art, ready } = useCoverArt(choice, author);

  const args = useMemo(() => {
    if (!game || !shown) return null;
    // the cover speaks the video's language, as its cards do
    const lang = shown.language;
    return {
      game,
      layout: displayLayout(game.layout),
      snaps: snapshots(game),
      visibility: preset("all"),
      options: {
        orientation: shown.height > shown.width ? ("portrait" as const) : ("landscape" as const),
      },
      plan: { from: shown.range_from, to: shown.range_to },
      t: i18n.getFixedT(lang),
      fmt: formatters(lang),
      cover: art,
    };
  }, [game, shown, art]);

  const drawPreview = useCallback(
    async (canvas: HTMLCanvasElement) => {
      if (!args) return;
      const { drawCoverStill } = await import("../domino/video/compose");
      await drawCoverStill(canvas, args);
    },
    [args],
  );

  const busy = stage === "download" || stage === "make" || stage === "save";

  const run = async () => {
    if (!shown || !args || !ready) return;
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setProgress(0);
    try {
      setStage("download");
      const src = await fetchVideo(api.videos.fileUrl(shown.id), setProgress, controller.signal);
      setStage("make");
      setProgress(0);
      const { rewriteCover } = await import("../domino/video/rewriteCover");
      const result = await rewriteCover(src, args, setProgress, controller.signal);
      setStage("save");
      setProgress(0);
      await api.videos.replaceFile(
        shown.id,
        coverMeta(choice),
        result.blob,
        setProgress,
        controller.signal,
      );
      // the poster is the frame at 1 s: the new cover
      await savePoster(shown.id, result.blob);
      onChanged(await api.videos.get(shown.id));
      setStage("done");
    } catch (e) {
      if (!isAbort(e)) {
        console.error("change cover", e);
        setError(e);
      }
      setStage("choose");
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  };

  const close = () => {
    if (busy) {
      // Cancel stops the work; nothing is replaced until the upload ends
      abort.current?.abort();
      return;
    }
    onClose();
  };

  const orientation = args?.options.orientation ?? "landscape";

  return (
    <AppModal
      isOpen={!!video}
      onClose={close}
      wide
      icon={ImageIcon}
      title={t("game.video.changeCover.title")}
      description={t("game.video.changeCover.description")}
      submitLabel={stage === "done" ? t("common.close") : t("game.video.changeCover.submit")}
      submitDisabled={stage !== "done" && (busy || !args || !ready || support !== "ok")}
      hideCancel={stage === "done"}
      error={error}
      onSubmit={() => (stage === "done" ? onClose() : void run())}
    >
      {support === "noWebCodecs" || support === "noH264" ? (
        <p className="text-sm text-error-primary" role="alert">
          {t(`game.video.unsupported.${support}`)}
        </p>
      ) : stage === "done" ? (
        <p className="text-sm text-secondary" role="status">
          {t("game.video.changeCover.done", { title: shown?.title ?? "" })}
        </p>
      ) : busy ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <span className="text-sm text-secondary">
            {t(`game.video.changeCover.${stage}`, { percent: fmt.percent(progress) })}
          </span>
          <ProgressBar value={progress} />
          <p className="text-xs text-tertiary">{t("game.video.changeCover.help")}</p>
        </div>
      ) : !args ? (
        <p className="text-sm text-tertiary">{t("common.loading")}</p>
      ) : (
        <CoverPicker
          choice={choice}
          onChange={setChoice}
          orientation={orientation}
          drawPreview={drawPreview}
          previewKey={args}
          allowNone={false}
        />
      )}
    </AppModal>
  );
}
