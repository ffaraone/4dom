/** A user's profile (F8.15): photo, name, bio and what they published (F8.16). */
import { ArrowLeft, UserPen } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Button } from "@/components/base/buttons/button";
import { api } from "../api/client";
import type { UserProfile } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { Place } from "../components/CountryFlag";
import { RatingLine } from "../components/StarRating";
import { EditProfileDialog } from "../components/EditProfileDialog";
import { Notice } from "../components/Notice";
import { Page } from "../components/PageHeader";
import { UserAvatar } from "../components/UserAvatar";
import { errorMessage } from "../i18n/errors";
import { type ContentKind, PublishedList } from "./ExplorePage";
import { useFormat } from "../i18n/format";

export function ProfilePage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { id = "" } = useParams();
  const { user } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<ContentKind>("games");
  const isMe = user?.id === id;

  useEffect(() => {
    setProfile(null);
    setError(null);
    api.users.get(id).then(setProfile).catch(setError);
  }, [id]);

  // your own profile follows your edits at once
  const shown =
    isMe && profile && user
      ? {
          ...profile,
          name: user.name,
          bio: user.bio,
          avatar_url: user.avatar_url,
          city: user.city,
          country: user.country,
        }
      : profile;

  return (
    <Page>
      <div>
        <Button color="link-gray" size="sm" iconLeading={ArrowLeft} href="/people">
          {t("people.back")}
        </Button>
      </div>
      {error ? (
        <Notice tone="error">{errorMessage(error)}</Notice>
      ) : !shown ? (
        <p className="text-sm text-tertiary">{t("common.loading")}</p>
      ) : (
        <section className="card flex flex-col gap-6 p-6 sm:flex-row sm:items-start">
          <UserAvatar user={shown} size="2xl" className="size-24 sm:size-32" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <h1 className="text-display-xs font-semibold text-primary">{shown.name}</h1>
                {shown.username && (
                  <p className="text-md text-tertiary">
                    {t("share.username", { username: shown.username })}
                  </p>
                )}
                <Place
                  city={shown.city}
                  country={shown.country}
                  className="mt-1 text-md text-secondary"
                />
                {shown.rating.count > 0 && (
                  <RatingLine rating={shown.rating} size="md" className="mt-1" />
                )}
              </div>
              {isMe && (
                <Button color="secondary" iconLeading={UserPen} onPress={() => setEditing(true)}>
                  {t("profile.edit")}
                </Button>
              )}
            </div>
            {shown.bio ? (
              <p className="text-md whitespace-pre-line text-secondary">{shown.bio}</p>
            ) : (
              <p className="text-md text-tertiary italic">
                {isMe ? t("profile.noBioMine") : t("profile.noBio")}
              </p>
            )}
            <p className="text-sm text-tertiary">
              {t("profile.memberSince", { date: fmt.date(shown.created_at) })}
            </p>
          </div>
        </section>
      )}
      {shown && (
        <section className="flex flex-col gap-4">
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
            <ButtonGroupItem id="games">
              {t("profile.games", { count: shown.published_games })}
            </ButtonGroupItem>
            <ButtonGroupItem id="videos">
              {t("profile.videos", { count: shown.published_videos })}
            </ButtonGroupItem>
          </ButtonGroup>
          <PublishedList
            kind={kind}
            owner={id}
            empty={isMe ? t(`profile.nothingMine.${kind}`) : t(`profile.nothing.${kind}`)}
          />
        </section>
      )}
      {isMe && <EditProfileDialog isOpen={editing} onClose={() => setEditing(false)} />}
    </Page>
  );
}
