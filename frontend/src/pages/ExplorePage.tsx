/** Published games and videos (F8.9), newest first, searchable by title. */
import { Search, SearchX } from "lucide-react";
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
import { errorMessage } from "../i18n/errors";

export type ContentKind = "games" | "videos";
const KINDS: ContentKind[] = ["games", "videos"];
const SORTS: ExploreSort[] = ["newest", "rating"];
const PAGE_SIZE = 24;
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
  empty,
}: {
  kind: ContentKind;
  q?: string;
  owner?: string;
  sort?: ExploreSort;
  empty: string;
}) {
  const { t } = useTranslation();
  const [items, setItems] = useState<(GameSummary | Video)[] | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const fetchPage = (offset: number) =>
    kind === "games"
      ? api.explore.games(q, owner, PAGE_SIZE, offset, sort)
      : api.explore.videos(q, owner, PAGE_SIZE, offset, sort);

  useEffect(() => {
    let live = true;
    setItems(null);
    setError(null);
    const id = setTimeout(() => {
      (kind === "games"
        ? api.explore.games(q, owner, PAGE_SIZE, 0, sort)
        : api.explore.videos(q, owner, PAGE_SIZE, 0, sort)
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
  }, [kind, q, owner, sort]);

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

/** The address of a list: only what differs from the defaults. */
function params(kind: ContentKind, q: string, sort: ExploreSort): Record<string, string> {
  return {
    ...(kind !== "games" ? { tab: kind } : {}),
    ...(q ? { q } : {}),
    ...(sort !== "newest" ? { sort } : {}),
  };
}

export function ExplorePage() {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const asked = search.get("tab") as ContentKind | null;
  const kind: ContentKind = asked && KINDS.includes(asked) ? asked : "games";
  const sort: ExploreSort = search.get("sort") === "rating" ? "rating" : "newest";
  const [query, setQuery] = useState(search.get("q") ?? "");
  const q = query.trim();

  // the tab and the search are in the address, so a search can be shared
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(params(kind, q, sort), { replace: true });
    }, SEARCH_DELAY);
    return () => clearTimeout(id);
  }, [kind, q, sort, setSearch]);

  const setKind = (next: ContentKind) => setSearch(params(next, q, sort), { replace: true });
  const setSort = (next: ExploreSort) => setSearch(params(kind, q, next), { replace: true });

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
      <PublishedList
        kind={kind}
        q={q}
        sort={sort}
        empty={q ? t("explore.noMatch", { query: q }) : t(`explore.empty.${kind}`)}
      />
    </Page>
  );
}
