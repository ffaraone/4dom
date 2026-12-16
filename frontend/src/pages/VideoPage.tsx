/** One saved video on its own page (F8.8): watched by anyone who may see it. */
import {
  ArrowLeft,
  Award,
  Download,
  Gamepad2,
  Globe,
  GlobeLock,
  Image as ImageIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { api } from "../api/client";
import type { Video } from "../api/types";
import { ChangeCoverDialog, canChangeCover } from "../components/ChangeCoverDialog";
import { PublicBadge } from "../components/ContentCards";
import { PickBadge } from "../components/PickSeal";
import { Notice } from "../components/Notice";
import { Page } from "../components/PageHeader";
import { RatingPanel } from "../components/StarRating";
import { downloadUrl } from "../components/SavedVideos";
import { UserAvatar } from "../components/UserAvatar";
import { formatLength } from "../components/VideoExportDialog";
import { ReviewBadge, setPublication, wantsPublic } from "../components/VideoReview";
import { errorMessage } from "../i18n/errors";
import { useFormat } from "../i18n/format";

export function VideoPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { id = "" } = useParams();
  const [video, setVideo] = useState<Video | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [changingCover, setChangingCover] = useState(false);

  useEffect(() => {
    setVideo(null);
    setError(null);
    api.videos.get(id).then(setVideo).catch(setError);
  }, [id]);

  /** ask for publication, withdraw the request, or unpublish */
  const togglePublic = async () => {
    if (!video) return;
    setBusy(true);
    try {
      setVideo(await setPublication(video, !wantsPublic(video)));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  /** an admin picks the video, or takes the pick back */
  const togglePick = async () => {
    if (!video) return;
    setBusy(true);
    try {
      setVideo(await api.videos.pick(video.id, !video.can_unpick));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <div>
        <Button color="link-gray" size="sm" iconLeading={ArrowLeft} href="/explore?tab=videos">
          {t("explore.title")}
        </Button>
      </div>
      {error && !video ? (
        <Notice tone="error">{errorMessage(error)}</Notice>
      ) : !video ? (
        <p className="text-sm text-tertiary">{t("common.loading")}</p>
      ) : (
        <article className="flex flex-col gap-4">
          <video
            // a new cover is a new file (F4.18): a new player for it
            key={`${video.id}:${video.size}`}
            src={api.videos.fileUrl(video.id, false, video.size)}
            poster={video.poster_url ?? undefined}
            controls
            playsInline
            width={video.width}
            height={video.height}
            className="mx-auto h-auto max-h-[70vh] w-auto max-w-full rounded-xl bg-primary-solid"
          />
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-2">
              <h1 className="text-display-xs font-semibold text-primary">{video.title}</h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-tertiary">
                {video.owner && (
                  <Link
                    to={`/people/${video.owner.id}`}
                    className="flex items-center gap-2 font-medium text-secondary hover:underline"
                  >
                    <UserAvatar user={video.owner} size="xs" />
                    {video.owner.name}
                  </Link>
                )}
                <span>
                  {t("videoPage.meta", {
                    date: fmt.date(video.published_at ?? video.created_at),
                    length: formatLength(video.duration),
                  })}
                </span>
                <Badge
                  type="pill-color"
                  color={video.kind === "commentary" ? "brand" : "gray"}
                  size="sm"
                >
                  {t(`game.video.list.kind.${video.kind}`)}
                </Badge>
                {video.audience === "public" && <PublicBadge />}
                {video.pick && <PickBadge />}
                <ReviewBadge video={video} />
              </div>
              {video.game && (
                <Link
                  to={`/games/${video.game.id}/replay`}
                  className="flex items-center gap-1.5 text-sm font-semibold text-brand-secondary hover:underline"
                >
                  <Gamepad2 className="size-4" aria-hidden />
                  {t("videoPage.game", { title: video.game.title })}
                </Link>
              )}
            </div>
            <div className="flex gap-2">
              {(video.can_pick || video.can_unpick) && (
                <Button
                  color="secondary"
                  size="sm"
                  iconLeading={Award}
                  isLoading={busy}
                  onPress={() => void togglePick()}
                >
                  {video.can_unpick ? t("picks.remove") : t("picks.add")}
                </Button>
              )}
              {(video.can_publish || video.can_unpublish || video.can_withdraw) && (
                <Button
                  color="secondary"
                  size="sm"
                  iconLeading={wantsPublic(video) ? GlobeLock : Globe}
                  isLoading={busy}
                  onPress={() => void togglePublic()}
                >
                  {video.audience === "public"
                    ? t("publish.unpublish")
                    : video.review === "pending"
                      ? t("review.withdraw")
                      : t("review.request")}
                </Button>
              )}
              {canChangeCover(video) && video.game && (
                <Button
                  color="secondary"
                  size="sm"
                  iconLeading={ImageIcon}
                  onPress={() => setChangingCover(true)}
                >
                  {t("game.video.changeCover.action")}
                </Button>
              )}
              <Button
                color="secondary"
                size="sm"
                iconLeading={Download}
                onPress={() => downloadUrl(api.videos.fileUrl(video.id, true))}
              >
                {t("game.video.download")}
              </Button>
            </div>
          </div>
          {video.review === "pending" && <Notice>{t("review.pendingNotice")}</Notice>}
          {video.review === "rejected" && (
            <Notice tone="error">
              {t("review.rejectedNotice", { reason: video.review_reason ?? "" })}
            </Notice>
          )}
          {(video.audience === "public" || video.rating.count > 0) && (
            <div className="card p-4">
              <RatingPanel
                rating={video.rating}
                onRate={async (stars) => {
                  try {
                    setVideo(await api.videos.rate(video.id, stars));
                  } catch (e) {
                    setError(e);
                  }
                }}
              />
            </div>
          )}
          {error ? <Notice tone="error">{errorMessage(error)}</Notice> : null}
          <ChangeCoverDialog
            video={changingCover ? video : null}
            onClose={() => setChangingCover(false)}
            onChanged={setVideo}
          />
        </article>
      )}
    </Page>
  );
}
