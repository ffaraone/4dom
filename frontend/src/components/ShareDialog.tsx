/** Share a game with other users, read-only or for edit (F8.1). Opened by the game's owner. */
import { Search, Share2, UserPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { NativeSelect } from "@/components/base/select/select-native";
import { api } from "../api/client";
import type { Game, Share, SharePermission, UserCard } from "../api/types";
import { errorMessage } from "../i18n/errors";
import { AppModal } from "./AppModal";
import { UserAvatar } from "./UserAvatar";

const PERMISSIONS: SharePermission[] = ["view", "edit"];

/** Search results come this long after the last key press. */
const SEARCH_DELAY = 250;

function Person({ user }: { user: UserCard }) {
  const { t } = useTranslation();
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <UserAvatar user={user} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium text-primary">{user.name}</span>
        {user.username && (
          <span className="truncate text-xs text-tertiary">
            {t("share.username", { username: user.username })}
          </span>
        )}
      </span>
    </span>
  );
}

export function ShareDialog({
  game,
  isOpen,
  onClose,
}: {
  game: Game;
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [shares, setShares] = useState<Share[] | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<UserCard[]>([]);
  const [permission, setPermission] = useState<SharePermission>("view");
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    api.shares.list(game.id).then(setShares).catch(setError);
  }, [isOpen, game.id]);

  useEffect(() => {
    if (!isOpen || !query.trim()) {
      setFound([]);
      return;
    }
    const id = setTimeout(() => {
      api.users.search(query.trim(), 8).then(setFound).catch(setError);
    }, SEARCH_DELAY);
    return () => clearTimeout(id);
  }, [isOpen, query]);

  const close = () => {
    setQuery("");
    setPermission("view");
    onClose();
  };

  const put = async (user: UserCard, p: SharePermission, coAuthor?: boolean) => {
    setError(null);
    try {
      const share = await api.shares.put(game.id, user.id, p, coAuthor);
      setShares((list) => {
        const rest = (list ?? []).filter((s) => s.user.id !== user.id);
        return [...rest, share].sort((a, b) => a.user.name.localeCompare(b.user.name));
      });
    } catch (e) {
      setError(e);
    }
  };

  const remove = async (user: UserCard) => {
    setError(null);
    try {
      await api.shares.remove(game.id, user.id);
      setShares((list) => (list ?? []).filter((s) => s.user.id !== user.id));
    } catch (e) {
      setError(e);
    }
  };

  const sharedIds = new Set((shares ?? []).map((s) => s.user.id));
  // neither the owner nor someone who has it already
  const candidates = found.filter((u) => u.id !== game.owner_id && !sharedIds.has(u.id));
  const permissionOptions = PERMISSIONS.map((p) => ({
    value: p,
    label: t(`share.permission.${p}`),
  }));

  return (
    <AppModal
      isOpen={isOpen}
      onClose={close}
      icon={Share2}
      title={t("share.title")}
      description={t("share.description", { title: game.title })}
      submitLabel={t("common.done")}
      onSubmit={close}
      hideCancel
    >
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            icon={Search}
            label={t("share.searchLabel")}
            placeholder={t("share.searchPlaceholder")}
            value={query}
            onChange={setQuery}
            autoFocus
          />
        </div>
        <NativeSelect
          className="w-auto shrink-0"
          selectClassName="pr-9"
          aria-label={t("share.permissionLabel")}
          value={permission}
          onChange={(e) => setPermission(e.target.value as SharePermission)}
          options={permissionOptions}
        />
      </div>
      {query.trim() && (
        <ul className="flex flex-col gap-1" aria-label={t("share.results")}>
          {candidates.length === 0 ? (
            <li className="text-sm text-tertiary">{t("share.noResults")}</li>
          ) : (
            candidates.map((u) => (
              <li key={u.id} className="flex items-center gap-2">
                <Person user={u} />
                <Button
                  size="sm"
                  color="secondary"
                  iconLeading={UserPlus}
                  onPress={() => {
                    void put(u, permission);
                    setQuery("");
                  }}
                >
                  {t("share.add")}
                </Button>
              </li>
            ))
          )}
        </ul>
      )}

      <div className="flex flex-col gap-2 border-t border-secondary pt-4">
        <h4 className="text-sm font-semibold text-primary">{t("share.sharedWith")}</h4>
        {shares === null ? (
          <p className="text-sm text-tertiary">{t("common.loading")}</p>
        ) : shares.length === 0 ? (
          <p className="text-sm text-tertiary">{t("share.nobody")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {shares.map((s) => (
              <li key={s.user.id} className="flex flex-col gap-1.5">
                <span className="flex items-center gap-2">
                  <Person user={s.user} />
                  <NativeSelect
                    size="sm"
                    className="w-auto shrink-0"
                    selectClassName="pr-9"
                    aria-label={t("share.permissionFor", { name: s.user.name })}
                    value={s.permission}
                    onChange={(e) => void put(s.user, e.target.value as SharePermission)}
                    options={permissionOptions}
                  />
                  <Button
                    size="sm"
                    color="tertiary"
                    iconLeading={X}
                    aria-label={t("share.remove", { name: s.user.name })}
                    onPress={() => void remove(s.user)}
                  />
                </span>
                {s.permission === "edit" && (
                  <Checkbox
                    className="ml-10"
                    label={t("share.coAuthor")}
                    hint={t("share.coAuthorHint")}
                    isSelected={s.co_author}
                    onChange={(on) => void put(s.user, "edit", on)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {error ? <p className="text-sm text-error-primary">{errorMessage(error)}</p> : null}
    </AppModal>
  );
}
