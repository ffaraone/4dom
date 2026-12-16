/**
 * The videos saved to a game (F4.13), on the Replay tab: play, download, rename, delete, and
 * the space the user has left. Works in every browser, even one that cannot make videos.
 */
import {
  Download,
  ExternalLink,
  Film,
  Globe,
  GlobeLock,
  Image as ImageIcon,
  Mic,
  Pencil,
  Play,
  Trash2,
  Undo2,
  Video as VideoIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/base/badges/badges";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { Input } from "@/components/base/input/input";
import { api } from "../api/client";
import type { Video, VideoList } from "../api/types";
import { errorMessage } from "../i18n/errors";
import { useFormat } from "../i18n/format";
import { AppModal, ConfirmDialog } from "./AppModal";
import { ChangeCoverDialog, canChangeCover } from "./ChangeCoverDialog";
import { PublicBadge } from "./ContentCards";
import { formatLength } from "./VideoExportDialog";
import { ReviewBadge, setPublication } from "./VideoReview";

/** Save a file the server sends as an attachment, without leaving the page. */
export function downloadUrl(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** The game's videos, reloaded when `version` changes (after a save). */
export function useVideoList(gameId: string, version: number) {
  const [list, setList] = useState<VideoList | null>(null);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(async () => {
    try {
      setList(await api.videos.list(gameId));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [gameId]);
  useEffect(() => {
    void reload();
  }, [reload, version]);
  return { list, error, reload };
}

export function SavedVideos({
  gameId,
  version,
  canSave = true,
}: {
  gameId: string;
  version: number;
  /** false on a game shared read-only: no quota to show */
  canSave?: boolean;
}) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { list, error, reload } = useVideoList(gameId, version);
  const navigate = useNavigate();
  const [actionError, setActionError] = useState<unknown>(null);
  const [playing, setPlaying] = useState<Video | null>(null);
  const [renaming, setRenaming] = useState<Video | null>(null);
  const [deleting, setDeleting] = useState<Video | null>(null);
  const [changingCover, setChangingCover] = useState<Video | null>(null);

  if (error) return <p className="text-xs text-error-primary">{errorMessage(error)}</p>;
  if (!list) return <p className="text-xs text-tertiary">{t("common.loading")}</p>;

  const onAction = (video: Video, key: string | number) => {
    if (key === "open") navigate(`/videos/${video.id}`);
    else if (key === "publish" || key === "unpublish" || key === "withdraw")
      setPublication(video, key === "publish")
        .then(() => reload())
        .catch(setActionError);
    else if (key === "play") setPlaying(video);
    else if (key === "download") downloadUrl(api.videos.fileUrl(video.id, true));
    else if (key === "rename") setRenaming(video);
    else if (key === "cover") setChangingCover(video);
    else if (key === "delete") setDeleting(video);
  };

  return (
    <div className="flex flex-col gap-2">
      <h5 className="text-xs font-semibold text-secondary">{t("game.video.list.title")}</h5>
      {list.videos.length === 0 ? (
        <p className="text-xs text-tertiary">{t("game.video.list.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-secondary rounded-lg ring-1 ring-secondary">
          {list.videos.map((v) => (
            <li key={v.id} className="flex items-center gap-2 px-3 py-2">
              <button
                type="button"
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                onClick={() => setPlaying(v)}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-secondary text-brand-secondary">
                  {v.kind === "commentary" ? (
                    v.has_camera ? (
                      <VideoIcon className="size-4" />
                    ) : (
                      <Mic className="size-4" />
                    )
                  ) : (
                    <Film className="size-4" />
                  )}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-primary">{v.title}</span>
                  <span className="truncate text-xs text-tertiary">
                    {t("game.video.list.meta", {
                      date: fmt.date(v.created_at),
                      length: formatLength(v.duration),
                      size: fmt.size(v.size),
                    })}
                  </span>
                  {v.review === "rejected" && v.review_reason && (
                    <span className="text-xs text-error-primary">
                      {t("review.rejectedReason", { reason: v.review_reason })}
                    </span>
                  )}
                </span>
              </button>
              {v.audience === "public" && <PublicBadge />}
              <ReviewBadge video={v} />
              <Badge type="pill-color" color={v.kind === "commentary" ? "brand" : "gray"} size="sm">
                {t(`game.video.list.kind.${v.kind}`)}
              </Badge>
              <Dropdown.Root>
                <Dropdown.DotsButton aria-label={t("common.actions")} />
                <Dropdown.Popover className="w-min">
                  <Dropdown.Menu aria-label={t("common.actions")} onAction={(k) => onAction(v, k)}>
                    <Dropdown.Item id="play" icon={Play} label={t("game.video.list.play")} />
                    <Dropdown.Item id="open" icon={ExternalLink} label={t("videoPage.open")} />
                    {v.can_publish && (
                      <Dropdown.Item id="publish" icon={Globe} label={t("review.request")} />
                    )}
                    {v.can_withdraw && (
                      <Dropdown.Item id="withdraw" icon={Undo2} label={t("review.withdraw")} />
                    )}
                    {v.can_unpublish && (
                      <Dropdown.Item
                        id="unpublish"
                        icon={GlobeLock}
                        label={t("publish.unpublish")}
                      />
                    )}
                    <Dropdown.Item id="download" icon={Download} label={t("game.video.download")} />
                    {v.access !== "view" && (
                      <Dropdown.Item
                        id="rename"
                        icon={Pencil}
                        label={t("game.video.list.rename")}
                      />
                    )}
                    {canChangeCover(v) && (
                      <Dropdown.Item
                        id="cover"
                        icon={ImageIcon}
                        label={t("game.video.changeCover.action")}
                      />
                    )}
                    {v.can_delete && (
                      <Dropdown.Item id="delete" icon={Trash2} label={t("common.delete")} />
                    )}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown.Root>
            </li>
          ))}
        </ul>
      )}
      {canSave && (
        <p className="text-xs text-tertiary">
          {t("game.video.list.usage", { used: fmt.size(list.usage), quota: fmt.size(list.quota) })}
        </p>
      )}

      {actionError ? (
        <p className="text-xs text-error-primary">{errorMessage(actionError)}</p>
      ) : null}
      <PlayerDialog video={playing} onClose={() => setPlaying(null)} />
      <ChangeCoverDialog
        video={changingCover}
        onClose={() => setChangingCover(null)}
        onChanged={() => void reload()}
      />
      <RenameDialog
        video={renaming}
        onClose={() => setRenaming(null)}
        onDone={() => void reload()}
      />
      <ConfirmDialog
        question={
          deleting && {
            title: t("game.video.list.deleteTitle"),
            message: t("game.video.list.deleteMessage", { title: deleting.title }),
            confirm: t("common.delete"),
            icon: Trash2,
          }
        }
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await api.videos.remove(deleting.id);
          await reload();
        }}
      />
    </div>
  );
}

/** Watch a saved video; the server answers range requests, so it can be scrubbed. */
function PlayerDialog({ video, onClose }: { video: Video | null; onClose: () => void }) {
  const { t } = useTranslation();
  const last = useRef(video);
  if (video) last.current = video;
  const shown = video ?? last.current;
  const portrait = shown ? shown.height > shown.width : false;
  return (
    <AppModal
      isOpen={video !== null}
      onClose={onClose}
      wide
      icon={Play}
      title={shown?.title ?? ""}
      submitLabel={t("game.video.download")}
      cancelLabel={t("common.close")}
      onSubmit={() => {
        if (shown) downloadUrl(api.videos.fileUrl(shown.id, true));
      }}
    >
      {video && (
        <video
          src={api.videos.fileUrl(video.id, false, video.size)}
          controls
          autoPlay
          playsInline
          className={portrait ? "mx-auto max-h-[60vh] rounded-lg" : "w-full rounded-lg"}
        />
      )}
    </AppModal>
  );
}

function RenameDialog({
  video,
  onClose,
  onDone,
}: {
  video: Video | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (video) {
      setTitle(video.title);
      setError(null);
    }
  }, [video]);
  const save = async () => {
    if (!video || !title.trim()) return;
    setBusy(true);
    try {
      await api.videos.rename(video.id, title.trim());
      onDone();
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AppModal
      isOpen={video !== null}
      onClose={onClose}
      icon={Pencil}
      title={t("game.video.list.renameTitle")}
      submitLabel={t("common.save")}
      submitDisabled={!title.trim()}
      onSubmit={save}
      busy={busy}
      error={error}
    >
      <Input
        label={t("game.video.titleLabel")}
        value={title}
        onChange={setTitle}
        maxLength={200}
        autoFocus
      />
    </AppModal>
  );
}
