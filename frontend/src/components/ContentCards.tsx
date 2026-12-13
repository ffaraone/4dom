/** Cards for published content (F8.9, F8.15): on Explore and on profiles. */
import { Film, Globe, Mic, Video as VideoIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Badge } from "@/components/base/badges/badges";
import type { GameSummary, Video } from "../api/types";
import { resultText } from "../domino/describe";
import { useFormat } from "../i18n/format";
import { UserAvatar } from "./UserAvatar";
import { formatLength } from "./VideoExportDialog";

/** Marks a published game or video. */
export function PublicBadge({ size = "sm" }: { size?: "sm" | "md" }) {
  const { t } = useTranslation();
  return (
    <Badge type="pill-color" color="blue" size={size}>
      <span className="flex items-center gap-1">
        <Globe className="size-3" aria-hidden />
        {t("publish.public")}
      </span>
    </Badge>
  );
}

function Byline({
  owner,
  date,
}: {
  owner: { name: string; avatar_url: string | null } | null;
  date: string | null;
}) {
  const fmt = useFormat();
  return (
    <span className="flex min-w-0 items-center gap-2 text-xs text-tertiary">
      {owner && <UserAvatar user={owner} size="xs" />}
      <span className="truncate">
        {owner?.name}
        {date && ` · ${fmt.date(date)}`}
      </span>
    </span>
  );
}

export function GameCard({ game }: { game: GameSummary }) {
  const { t } = useTranslation();
  const state =
    game.status === "finished" && game.result
      ? resultText(game.result, game.players, t).summary
      : game.status
        ? t("game.statusLine", { status: t(`game.status.${game.status}`), move: game.move_count })
        : t("game.setupIncomplete");
  return (
    <Link
      to={`/games/${game.id}`}
      className="card flex h-full flex-col gap-2 p-4 outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2"
    >
      <span className="truncate text-md font-semibold text-primary">{game.title}</span>
      <span className="truncate text-sm text-secondary">{game.players.join(" · ")}</span>
      <span className="line-clamp-2 text-sm text-tertiary">{state}</span>
      {game.excerpt && <span className="line-clamp-3 text-sm text-secondary">{game.excerpt}</span>}
      <span className="mt-auto pt-1">
        <Byline owner={game.owner} date={game.published_at} />
      </span>
    </Link>
  );
}

export function VideoCard({ video }: { video: Video }) {
  const { t } = useTranslation();
  const KindIcon = video.kind === "commentary" ? (video.has_camera ? VideoIcon : Mic) : Film;
  return (
    <Link
      to={`/videos/${video.id}`}
      className="card flex h-full flex-col overflow-hidden outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2"
    >
      <span className="relative flex aspect-video items-center justify-center bg-brand-secondary">
        {video.poster_url ? (
          <img src={video.poster_url} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <KindIcon className="size-8 text-brand-secondary" aria-hidden />
        )}
        <span className="absolute right-2 bottom-2 rounded bg-overlay/80 px-1.5 py-0.5 text-xs font-medium text-white">
          {formatLength(video.duration)}
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-2 p-4">
        <span className="flex items-start justify-between gap-2">
          <span className="line-clamp-2 text-md font-semibold text-primary">{video.title}</span>
          <Badge type="pill-color" color={video.kind === "commentary" ? "brand" : "gray"} size="sm">
            {t(`game.video.list.kind.${video.kind}`)}
          </Badge>
        </span>
        <span className="mt-auto">
          <Byline owner={video.owner} date={video.published_at} />
        </span>
      </span>
    </Link>
  );
}

/** A responsive grid of cards. */
export function CardGrid({ children }: { children: ReactNode }) {
  return <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>;
}
