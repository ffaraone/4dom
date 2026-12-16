/** Cards for published content (F8.9, F8.15): on Explore and on profiles. */
import { Film, Globe, Mic, Video as VideoIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Badge } from "@/components/base/badges/badges";
import { cx } from "@/utils/cx";
import type { GameSummary, Video } from "../api/types";
import { resultText } from "../domino/describe";
import { useFormat } from "../i18n/format";
import { PickSeal } from "./PickSeal";
import { RatingLine } from "./StarRating";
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

type Person = { id?: string; name: string; avatar_url: string | null };

/** The authors' faces and names, and when it was published. */
export function Byline({ people, date }: { people: Person[]; date: string | null }) {
  const fmt = useFormat();
  return (
    <span className="flex min-w-0 items-center gap-2 text-xs text-tertiary">
      {people.length > 0 && (
        <span className="flex shrink-0 -space-x-1.5">
          {people.slice(0, 3).map((p, i) => (
            <UserAvatar key={p.id ?? i} user={p} size="xs" className="ring-2 ring-bg-primary" />
          ))}
        </span>
      )}
      <span className="truncate">
        {fmt.list(people.map((p) => p.name))}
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
      className="card relative flex h-full flex-col gap-2 p-4 outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2"
    >
      {/* the rosette's centre (45% down the picture: the ribbons hang below) on the corner */}
      {game.pick && (
        <PickSeal className="pointer-events-none absolute top-0 right-0 z-10 translate-x-1/2 -translate-y-[45%]" />
      )}
      <span className={cx("truncate text-md font-semibold text-primary", game.pick && "pr-3")}>
        {game.title}
      </span>
      <span className="truncate text-sm text-secondary">{game.players.join(" · ")}</span>
      <span className="line-clamp-2 text-sm text-tertiary">{state}</span>
      {game.excerpt && <span className="line-clamp-3 text-sm text-secondary">{game.excerpt}</span>}
      <span className="mt-auto flex flex-col gap-2 pt-1">
        {game.rating.count > 0 && <RatingLine rating={game.rating} />}
        <Byline people={game.authors} date={game.published_at} />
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
        {video.pick && <PickSeal className="absolute top-2 left-2" />}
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
        <span className="mt-auto flex flex-col gap-2">
          {video.rating.count > 0 && <RatingLine rating={video.rating} />}
          <Byline people={video.owner ? [video.owner] : []} date={video.published_at} />
        </span>
      </span>
    </Link>
  );
}

/** A responsive grid of cards. */
export function CardGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cx("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>{children}</ul>;
}
