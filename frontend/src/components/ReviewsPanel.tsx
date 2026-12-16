/**
 * Videos waiting for an admin's review (specs/access-policy.md), on the admin page: watch
 * one, then publish it or reject it with a reason its owner will read.
 */
import { Check, Film, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { api } from "../api/client";
import type { Video } from "../api/types";
import { errorMessage } from "../i18n/errors";
import { useFormat } from "../i18n/format";
import { AppModal } from "./AppModal";
import { formatLength } from "./VideoExportDialog";

const REASON_MAX = 1000;

function RejectDialog({
  video,
  onClose,
  onDone,
}: {
  video: Video | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    setReason("");
    setError(null);
  }, [video]);

  const save = async () => {
    if (!video) return;
    setBusy(true);
    setError(null);
    try {
      await api.admin.review(video.id, false, reason.trim());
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
      icon={X}
      tone="error"
      title={t("admin.reviews.rejectTitle", { title: video?.title ?? "" })}
      description={t("admin.reviews.rejectDescription")}
      submitLabel={t("admin.reviews.reject")}
      submitDisabled={!reason.trim()}
      onSubmit={save}
      busy={busy}
      error={error}
    >
      <Input
        label={t("admin.reviews.reasonLabel")}
        maxLength={REASON_MAX}
        isRequired
        autoFocus
        value={reason}
        onChange={setReason}
      />
    </AppModal>
  );
}

export function ReviewsPanel() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [rejecting, setRejecting] = useState<Video | null>(null);
  const [accepting, setAccepting] = useState<string | null>(null);

  const load = useCallback(() => {
    api.admin.reviews().then(setVideos).catch(setError);
  }, []);
  useEffect(load, [load]);

  const accept = async (v: Video) => {
    setError(null);
    setAccepting(v.id);
    try {
      await api.admin.review(v.id, true);
      load();
    } catch (e) {
      setError(e);
    } finally {
      setAccepting(null);
    }
  };

  return (
    <section className="card flex flex-col gap-3 p-4">
      <div>
        <h2 className="text-md font-semibold text-primary">
          {t("admin.reviews.title")}
          {videos && videos.length > 0 && (
            <span className="ml-2 text-sm font-normal text-tertiary">
              {fmt.number(videos.length)}
            </span>
          )}
        </h2>
        <p className="text-sm text-tertiary">{t("admin.reviews.subtitle")}</p>
      </div>
      {error ? <p className="text-sm text-error-primary">{errorMessage(error)}</p> : null}
      {videos === null ? (
        <p className="text-sm text-tertiary">{t("common.loading")}</p>
      ) : videos.length === 0 ? (
        <p className="text-sm text-tertiary">{t("admin.reviews.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-secondary rounded-lg ring-1 ring-secondary">
          {videos.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <Link to={`/videos/${v.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                {v.poster_url ? (
                  <img
                    src={v.poster_url}
                    alt=""
                    className="h-12 w-20 shrink-0 rounded-md bg-secondary object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-md bg-brand-secondary text-brand-secondary">
                    <Film className="size-5" aria-hidden />
                  </span>
                )}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-primary hover:underline">
                    {v.title}
                  </span>
                  <span className="truncate text-xs text-tertiary">
                    {t("admin.reviews.meta", {
                      name: v.owner?.name ?? "",
                      date: fmt.dateTime(v.review_requested_at ?? v.created_at),
                      length: formatLength(v.duration),
                    })}
                  </span>
                  {v.game && (
                    <span className="truncate text-xs text-tertiary">
                      {t("videoPage.game", { title: v.game.title })}
                    </span>
                  )}
                </span>
              </Link>
              <span className="flex gap-2">
                <Button size="sm" color="secondary" iconLeading={X} onPress={() => setRejecting(v)}>
                  {t("admin.reviews.reject")}
                </Button>
                <Button
                  size="sm"
                  iconLeading={Check}
                  isLoading={accepting === v.id}
                  onPress={() => void accept(v)}
                >
                  {t("admin.reviews.accept")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <RejectDialog video={rejecting} onClose={() => setRejecting(null)} onDone={load} />
    </section>
  );
}
