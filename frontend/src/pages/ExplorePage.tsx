/**
 * Published games and videos (F8.9), newest first, searchable by title. On top, the best
 * rated Capicúa Picks (games and videos an admin chose); *Picks only* lists them all.
 */
import { ArrowRight, Search, SearchX } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { api } from "../api/client";
import type { ExploreSort, GameSummary, Video } from "../api/types";
import { CardGrid, GameCard, VideoCard } from "../components/ContentCards";
import { Page, PageHeader } from "../components/PageHeader";
import { PickSeal } from "../components/PickSeal";
import { errorMessage } from "../i18n/errors";

export type ContentKind = "games" | "videos";
const KINDS: ContentKind[] = ["games", "videos"];
const SORTS: ExploreSort[] = ["newest", "rating"];
const PAGE_SIZE = 24;
/** how many picks the shelf on top of Explore shows: the best rated */
export const TOP_PICKS = 4;
const SEARCH_DELAY = 250;

/**
 * Published games or videos, one page at a time; `owner` narrows to one user's (a profile).
 * `q` is the title search.
 */
export function PublishedList({
  kind,
  q = "",
  owner,
  sort = "newest",
  picked = false,
  empty,
}: {
  kind: ContentKind;
  q?: string;
  owner?: string;
  sort?: ExploreSort;
  /** Capicúa Picks only */
  picked?: boolean;
  empty: string;
}) {
  const { t } = useTranslation();
  const [items, setItems] = useState<(GameSummary | Video)[] | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const fetchPage = (offset: number) =>
    kind === "games"
      ? api.explore.games(q, owner, PAGE_SIZE, offset, sort, picked)
      : api.explore.videos(q, owner, PAGE_SIZE, offset, sort, picked);

  useEffect(() => {
    let live = true;
    setItems(null);
    setError(null);
    const id = setTimeout(() => {
      (kind === "games"
        ? api.explore.games(q, owner, PAGE_SIZE, 0, sort, picked)
        : api.explore.videos(q, owner, PAGE_SIZE, 0, sort, picked)
      )
        .then((list) => {
          if (!live) return;
          setItems(list);
          setMore(list.length === PAGE_SIZE);
        })
        .catch((e) => live && setError(e));
    }, SEARCH_DELAY);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [kind, q, owner, sort, picked]);

  const loadMore = async () => {
    if (!items) return;
    setLoadingMore(true);
    try {
      const next = await fetchPage(items.length);
      setItems([...items, ...next]);
      setMore(next.length === PAGE_SIZE);
    } catch (e) {
      setError(e);
    } finally {
      setLoadingMore(false);
    }
  };

  if (error) return <p className="text-sm text-error-primary">{errorMessage(error)}</p>;
  if (items === null) return <p className="text-sm text-tertiary">{t("common.loading")}</p>;
  if (items.length === 0)
    return (
      <div className="card flex flex-col items-center gap-4 px-6 py-12 text-center">
        <FeaturedIcon icon={SearchX} color="gray" theme="modern" size="lg" />
        <p className="text-md font-semibold text-primary">{empty}</p>
      </div>
    );
  return (
    <>
      <CardGrid>
        {items.map((item) => (
          <li key={item.id}>
            {kind === "games" ? (
              <GameCard game={item as GameSummary} />
            ) : (
              <VideoCard video={item as Video} />
            )}
          </li>
        ))}
      </CardGrid>
      {more && (
        <Button
          color="secondary"
          className="self-center"
          isLoading={loadingMore}
          onPress={() => void loadMore()}
        >
          {t("people.loadMore")}
        </Button>
      )}
    </>
  );
}

/** The best rated Capicúa Picks of a kind, on top of Explore; nothing when there are none. */
function TopPicks({ kind, onSeeAll }: { kind: ContentKind; onSeeAll: () => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<(GameSummary | Video)[]>([]);

  useEffect(() => {
    let live = true;
    setItems([]);
    (kind === "games"
      ? api.explore.games("", undefined, TOP_PICKS, 0, "rating", true)
      : api.explore.videos("", undefined, TOP_PICKS, 0, "rating", true)
    )
      .then((list) => live && setItems(list))
      .catch(() => live && setItems([])); // the shelf is a bonus: the list below still works
    return () => {
      live = false;
    };
  }, [kind]);

  if (items.length === 0) return null;
  return (
    <section
      aria-labelledby="top-picks"
      className="flex flex-col gap-4 rounded-2xl bg-secondary p-4 ring-1 ring-secondary ring-inset sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <PickSeal size="lg" className="-my-2" decorative />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id="top-picks" className="text-lg font-semibold text-primary">
            {t("picks.title")}
          </h2>
          <p className="text-sm text-tertiary">{t(`picks.subtitle.${kind}`)}</p>
        </div>
        <Button color="link-color" size="sm" iconTrailing={ArrowRight} onPress={onSeeAll}>
          {t("picks.seeAll")}
        </Button>
      </div>
      {/* one row of four on wide screens */}
      <CardGrid className="lg:grid-cols-2 xl:grid-cols-4">
        {items.map((item) => (
          <li key={item.id}>
            {kind === "games" ? (
              <GameCard game={item as GameSummary} />
            ) : (
              <VideoCard video={item as Video} />
            )}
          </li>
        ))}
      </CardGrid>
    </section>
  );
}

/** The address of a list: only what differs from the defaults. */
function params(
  kind: ContentKind,
  q: string,
  sort: ExploreSort,
  picked: boolean,
): Record<string, string> {
  return {
    ...(kind !== "games" ? { tab: kind } : {}),
    ...(q ? { q } : {}),
    ...(sort !== "newest" ? { sort } : {}),
    ...(picked ? { picks: "1" } : {}),
  };
}

export function ExplorePage() {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const asked = search.get("tab") as ContentKind | null;
  const kind: ContentKind = asked && KINDS.includes(asked) ? asked : "games";
  const sort: ExploreSort = search.get("sort") === "rating" ? "rating" : "newest";
  const picked = search.get("picks") === "1";
  const [query, setQuery] = useState(search.get("q") ?? "");
  const q = query.trim();

  // the tab and the search are in the address, so a search can be shared
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(params(kind, q, sort, picked), { replace: true });
    }, SEARCH_DELAY);
    return () => clearTimeout(id);
  }, [kind, q, sort, picked, setSearch]);

  const setKind = (next: ContentKind) =>
    setSearch(params(next, q, sort, picked), { replace: true });
  const setSort = (next: ExploreSort) =>
    setSearch(params(kind, q, next, picked), { replace: true });
  // all the picks: best rated first, like the shelf
  const setPicked = (next: boolean) =>
    setSearch(params(kind, q, next ? "rating" : sort, next), { replace: true });

  return (
    <Page>
      <PageHeader title={t("explore.title")} description={t("explore.subtitle")} />
      <div className="flex flex-wrap items-center gap-3">
        <ButtonGroup
          size="sm"
          aria-label={t("explore.kindLabel")}
          disallowEmptySelection
          selectedKeys={[kind]}
          onSelectionChange={(keys) => {
            const [next] = [...keys];
            if (next) setKind(next as ContentKind);
          }}
        >
          {KINDS.map((k) => (
            <ButtonGroupItem key={k} id={k}>
              {t(`explore.kinds.${k}`)}
            </ButtonGroupItem>
          ))}
        </ButtonGroup>
        <ButtonGroup
          size="sm"
          aria-label={t("explore.sortLabel")}
          disallowEmptySelection
          selectedKeys={[sort]}
          onSelectionChange={(keys) => {
            const [next] = [...keys];
            if (next) setSort(next as ExploreSort);
          }}
        >
          {SORTS.map((s) => (
            <ButtonGroupItem key={s} id={s}>
              {t(`explore.sorts.${s}`)}
            </ButtonGroupItem>
          ))}
        </ButtonGroup>
        <Button
          size="sm"
          color={picked ? "primary" : "secondary"}
          aria-pressed={picked}
          onPress={() => setPicked(!picked)}
        >
          <span className="flex items-center gap-1.5">
            <PickSeal size="xs" className="drop-shadow-none" decorative />
            {t("picks.only")}
          </span>
        </Button>
        <div className="w-full max-w-md">
          <Input
            icon={Search}
            aria-label={t("explore.searchLabel")}
            placeholder={t("explore.searchPlaceholder")}
            value={query}
            onChange={setQuery}
          />
        </div>
      </div>
      {!q && !picked && <TopPicks kind={kind} onSeeAll={() => setPicked(true)} />}
      <PublishedList
        kind={kind}
        q={q}
        sort={sort}
        picked={picked}
        empty={
          q
            ? t("explore.noMatch", { query: q })
            : picked
              ? t(`picks.empty.${kind}`)
              : t(`explore.empty.${kind}`)
        }
      />
    </Page>
  );
}
