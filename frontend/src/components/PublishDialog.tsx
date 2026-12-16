/**
 * Publish or unpublish a game (F8.7), and in the same step its videos, whoever saved them.
 * A game is published at once; a ticked video is a request an admin reviews (it stays private
 * until accepted). Publishing a game does not publish its videos: each one is chosen here.
 */
import { Globe } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { RadioButton, RadioGroup } from "@/components/base/radio-buttons/radio-buttons";
import { api } from "../api/client";
import type { Audience, Game, Video } from "../api/types";
import { AppModal } from "./AppModal";
import { Notice } from "./Notice";
import { setPublication, wantsPublic } from "./VideoReview";

export function PublishDialog({
  game,
  isOpen,
  onClose,
  onDone,
}: {
  game: Game;
  isOpen: boolean;
  onClose: () => void;
  /** the game as saved, and whether its videos changed */
  onDone: (game: Game, videosChanged: boolean) => void;
}) {
  const { t } = useTranslation();
  const [audience, setAudience] = useState<Audience>(game.audience);
  const [videos, setVideos] = useState<Video[] | null>(null);
  /** the videos to have public after saving */
  const [publicVideos, setPublicVideos] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAudience(game.audience);
    setError(null);
    setVideos(null);
    api.videos
      .list(game.id)
      .then((list) => {
        const mine = list.videos.filter((v) => v.can_publish || v.can_unpublish || v.can_withdraw);
        setVideos(mine);
        setPublicVideos(new Set(mine.filter(wantsPublic).map((v) => v.id)));
      })
      .catch(setError);
  }, [isOpen, game.id, game.audience]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved =
        audience !== game.audience ? await api.games.update(game.id, { audience }) : game;
      const changed = (videos ?? []).filter((v) => wantsPublic(v) !== publicVideos.has(v.id));
      for (const v of changed) await setPublication(v, publicVideos.has(v.id));
      onDone(saved, changed.length > 0);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const unfinished = audience === "public" && game.state?.status !== "finished";

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      icon={Globe}
      title={t("publish.title")}
      description={t("publish.description")}
      submitLabel={t("common.save")}
      onSubmit={save}
      busy={busy}
      error={error}
    >
      <RadioGroup
        aria-label={t("publish.gameLabel")}
        value={audience}
        onChange={(v) => setAudience(v as Audience)}
      >
        <RadioButton value="private" label={t("publish.private")} hint={t("publish.privateHint")} />
        <RadioButton value="public" label={t("publish.public")} hint={t("publish.publicHint")} />
      </RadioGroup>
      {unfinished && <Notice>{t("publish.unfinished")}</Notice>}

      {videos && videos.length > 0 && (
        <fieldset className="flex flex-col gap-2 border-t border-secondary pt-4">
          <legend className="pb-2 text-sm font-semibold text-primary">{t("publish.videos")}</legend>
          <p className="text-xs text-tertiary">{t("publish.videosHelp")}</p>
          {videos.map((v) => (
            <Checkbox
              key={v.id}
              label={v.title}
              hint={
                v.review === "pending"
                  ? t("review.pending")
                  : v.review === "rejected"
                    ? t("review.rejectedReason", { reason: v.review_reason ?? "" })
                    : t(`game.video.list.kind.${v.kind}`)
              }
              isSelected={publicVideos.has(v.id)}
              onChange={(on) => {
                const next = new Set(publicVideos);
                if (on) next.add(v.id);
                else next.delete(v.id);
                setPublicVideos(next);
              }}
            />
          ))}
        </fieldset>
      )}
    </AppModal>
  );
}
