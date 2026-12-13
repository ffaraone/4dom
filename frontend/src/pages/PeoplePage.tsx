/** Everyone who uses the app (F8.14): search by name or username, open a profile. */
import { Search, SearchX } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Place } from "../components/CountryFlag";
import { CountrySelect } from "../components/CountrySelect";
import { RatingLine } from "../components/StarRating";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { api } from "../api/client";
import type { UserSummary } from "../api/types";
import { Page, PageHeader } from "../components/PageHeader";
import { UserAvatar } from "../components/UserAvatar";
import { errorMessage } from "../i18n/errors";

const PAGE_SIZE = 24;
/** Search this long after the last key press. */
const SEARCH_DELAY = 250;

export function PersonCard({ person }: { person: UserSummary }) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/people/${person.id}`}
      className="card flex items-start gap-3 p-4 outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2"
    >
      <UserAvatar user={person} size="lg" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-md font-semibold text-primary">{person.name}</span>
        {person.username && (
          <span className="truncate text-sm text-tertiary">
            {t("share.username", { username: person.username })}
          </span>
        )}
        <Place city={person.city} country={person.country} className="text-sm text-tertiary" />
        {person.rating.count > 0 && <RatingLine rating={person.rating} />}
        {person.bio && <span className="line-clamp-2 text-sm text-secondary">{person.bio}</span>}
      </span>
    </Link>
  );
}

export function PeoplePage() {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const [query, setQuery] = useState(search.get("q") ?? "");
  const [country, setCountry] = useState<string | null>(search.get("country"));
  const [people, setPeople] = useState<UserSummary[] | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const q = query.trim();

  useEffect(() => {
    const id = setTimeout(() => {
      setSearch({ ...(q ? { q } : {}), ...(country ? { country } : {}) }, { replace: true });
      setError(null);
      api.users
        .search(q, PAGE_SIZE, 0, country ?? undefined)
        .then((list) => {
          setPeople(list);
          setMore(list.length === PAGE_SIZE);
        })
        .catch(setError);
    }, SEARCH_DELAY);
    return () => clearTimeout(id);
  }, [q, country, setSearch]);

  const loadMore = async () => {
    if (!people) return;
    setLoadingMore(true);
    try {
      const next = await api.users.search(q, PAGE_SIZE, people.length, country ?? undefined);
      setPeople([...people, ...next]);
      setMore(next.length === PAGE_SIZE);
    } catch (e) {
      setError(e);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Page>
      <PageHeader title={t("people.title")} description={t("people.subtitle")} />
      <div className="flex flex-wrap gap-3">
        <div className="w-full max-w-md">
          <Input
            icon={Search}
            aria-label={t("people.searchLabel")}
            placeholder={t("people.searchPlaceholder")}
            value={query}
            onChange={setQuery}
            autoFocus
          />
        </div>
        <CountrySelect
          className="w-full max-w-64"
          value={country}
          onChange={setCountry}
          placeholder={t("people.anyCountry")}
        />
      </div>
      {error ? <p className="text-sm text-error-primary">{errorMessage(error)}</p> : null}
      {people === null ? (
        <p className="text-sm text-tertiary">{t("common.loading")}</p>
      ) : people.length === 0 ? (
        <div className="card flex flex-col items-center gap-4 px-6 py-12 text-center">
          <FeaturedIcon icon={SearchX} color="gray" theme="modern" size="lg" />
          <p className="text-md font-semibold text-primary">
            {q ? t("people.empty", { query: q }) : t("people.emptyCountry")}
          </p>
        </div>
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {people.map((p) => (
              <li key={p.id} className="flex flex-col [&>a]:flex-1">
                <PersonCard person={p} />
              </li>
            ))}
          </ul>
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
      )}
    </Page>
  );
}
