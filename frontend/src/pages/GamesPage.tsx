import {
  FileArchive,
  FileUp,
  FolderOpen,
  LogOut,
  Plus,
  Shuffle,
  Trash2,
  SquareDashed,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Table, TableCard } from "@/components/application/table/table";
import { Badge } from "@/components/base/badges/badges";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Button } from "@/components/base/buttons/button";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { Input } from "@/components/base/input/input";
import { RadioButton, RadioGroup } from "@/components/base/radio-buttons/radio-buttons";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { api } from "../api/client";
import type { GameScope, GameSummary } from "../api/types";
import { SEAT_KEYS, mayImportExport } from "../api/types";
import { AppModal, ConfirmDialog } from "../components/AppModal";
import { shuffleDeal } from "../components/HandEditor";
import { Page, PageHeader } from "../components/PageHeader";
import { useAuth } from "../auth/AuthContext";
import { errorMessage } from "../i18n/errors";
import { useFormat } from "../i18n/format";
import { UserAvatar } from "../components/UserAvatar";
import { PublicBadge } from "../components/ContentCards";
import { downloadUrl } from "../components/SavedVideos";

export function GamesPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<GameSummary | null>(null);
  const [leaving, setLeaving] = useState<GameSummary | null>(null);
  const navigate = useNavigate();
  const { user } = useAuth();
  const [search, setSearch] = useSearchParams();
  const scopes: GameScope[] =
    user?.role === "admin" ? ["mine", "shared", "all"] : ["mine", "shared"];
  const asked = search.get("scope") as GameScope | null;
  const scope: GameScope = asked && scopes.includes(asked) ? asked : "mine";
  const setScope = (next: GameScope) =>
    setSearch(next === "mine" ? {} : { scope: next }, { replace: true });

  const load = useCallback(() => {
    setError(null);
    return api.games.list(scope).then(setGames).catch(setError);
  }, [scope]);
  useEffect(() => {
    setGames(null);
    void load();
  }, [load]);

  async function remove(g: GameSummary) {
    try {
      await api.games.remove(g.id);
      void load();
    } catch (e) {
      setError(e);
    }
  }

  async function leave(g: GameSummary) {
    try {
      if (user) await api.shares.remove(g.id, user.id);
      void load();
    } catch (e) {
      setError(e);
    }
  }

  const showOwner = scope !== "mine";

  const newButton = (
    <Button iconLeading={Plus} size="md" onPress={() => setCreating(true)}>
      {t("games.new")}
    </Button>
  );
  const actions = (
    <span className="flex gap-2">
      {mayImportExport(user) && (
        <Button color="secondary" iconLeading={FileUp} size="md" onPress={() => setImporting(true)}>
          {t("games.import")}
        </Button>
      )}
      {newButton}
    </span>
  );

  return (
    <Page>
      <PageHeader title={t("games.title")} description={t("games.subtitle")} actions={actions} />
      <ButtonGroup
        size="sm"
        aria-label={t("games.scopeLabel")}
        disallowEmptySelection
        selectedKeys={[scope]}
        onSelectionChange={(keys) => {
          const [next] = [...keys];
          if (next) setScope(next as GameScope);
        }}
      >
        {scopes.map((s) => (
          <ButtonGroupItem key={s} id={s}>
            {t(`games.scope.${s}`)}
          </ButtonGroupItem>
        ))}
      </ButtonGroup>
      {error ? <p className="text-sm text-error-primary">{errorMessage(error)}</p> : null}

      {games === null ? (
        <p className="text-sm text-tertiary">{t("common.loading")}</p>
      ) : games.length === 0 ? (
        <div className="card flex flex-col items-center gap-4 px-6 py-12 text-center">
          <FeaturedIcon
            icon={scope === "shared" ? Users : SquareDashed}
            color="gray"
            theme="modern"
            size="lg"
          />
          {scope === "shared" ? (
            <div className="flex flex-col gap-1">
              <p className="text-md font-semibold text-primary">{t("games.emptyShared")}</p>
              <p className="text-sm text-tertiary">{t("games.emptySharedHint")}</p>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <p className="text-md font-semibold text-primary">{t("games.empty")}</p>
                <p className="text-sm text-tertiary">{t("games.emptyHint")}</p>
              </div>
              {newButton}
            </>
          )}
        </div>
      ) : (
        <TableCard.Root size="sm">
          <TableCard.Header
            title={t(`games.scope.${scope}`)}
            badge={t("games.count", { count: games.length })}
          />
          <Table aria-label={t("games.title")} className="list">
            <Table.Header>
              <Table.Head id="title" isRowHeader label={t("games.columns.title")} />
              {showOwner && <Table.Head id="owner" label={t("games.columns.owner")} />}
              <Table.Head
                id="players"
                label={t("games.columns.players")}
                className="max-md:hidden"
              />
              <Table.Head id="opens" label={t("games.columns.opens")} className="max-sm:hidden" />
              <Table.Head id="moves" label={t("games.columns.moves")} />
              <Table.Head
                id="updated"
                label={t("games.columns.updated")}
                className="max-lg:hidden"
              />
              <Table.Head id="actions" aria-label={t("common.actions")} />
            </Table.Header>
            <Table.Body items={games}>
              {(g) => (
                <Table.Row
                  id={g.id}
                  className="cursor-pointer"
                  onAction={() => navigate(`/games/${g.id}`)}
                >
                  <Table.Cell>
                    <span className="flex items-center gap-2">
                      <span className="font-medium text-primary">{g.title}</span>
                      {g.audience === "public" && <PublicBadge />}
                      {g.access !== "owner" && scope === "shared" && (
                        <Badge
                          type="pill-color"
                          color={g.access === "edit" ? "brand" : "gray"}
                          size="sm"
                        >
                          {t(`share.permission.${g.access}`)}
                        </Badge>
                      )}
                      {g.shared_count > 0 && (
                        <span
                          className="flex items-center gap-1 text-xs text-tertiary"
                          title={t("games.sharedWith", { count: g.shared_count })}
                        >
                          <Users className="size-3.5" aria-hidden />
                          {fmt.number(g.shared_count)}
                        </span>
                      )}
                    </span>
                  </Table.Cell>
                  {showOwner && (
                    <Table.Cell>
                      {g.owner && (
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <UserAvatar user={g.owner} size="xs" />
                          {g.owner.name}
                        </span>
                      )}
                    </Table.Cell>
                  )}
                  <Table.Cell className="max-md:hidden">{g.players.join(" · ")}</Table.Cell>
                  <Table.Cell className="max-sm:hidden">
                    {t(`seats.${SEAT_KEYS[g.first_seat]}`)}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge type="pill-color" color={g.move_count ? "brand" : "gray"} size="sm">
                      {fmt.number(g.move_count)}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap max-lg:hidden">
                    {fmt.dateTime(g.updated_at)}
                  </Table.Cell>
                  <Table.Cell className="w-12 px-4">
                    <Dropdown.Root>
                      <Dropdown.DotsButton aria-label={t("common.actions")} />
                      <Dropdown.Popover className="w-min">
                        <Dropdown.Menu
                          aria-label={t("common.actions")}
                          onAction={(key) =>
                            key === "open"
                              ? navigate(`/games/${g.id}`)
                              : key === "export"
                                ? downloadUrl(api.games.exportUrl(g.id))
                                : key === "leave"
                                  ? setLeaving(g)
                                  : setDeleting(g)
                          }
                        >
                          <Dropdown.Item id="open" icon={FolderOpen} label={t("common.open")} />
                          {/* the owner exports (once an admin allowed it), an admin any game */}
                          {mayImportExport(user) &&
                            (g.access === "owner" || user?.role === "admin") && (
                              <Dropdown.Item
                                id="export"
                                icon={FileArchive}
                                label={t("games.export")}
                              />
                            )}
                          {/* the owner deletes; an admin too, as a moderator (All games) */}
                          {g.can_delete && (
                            <Dropdown.Item id="delete" icon={Trash2} label={t("common.delete")} />
                          )}
                          {g.access !== "owner" && scope === "shared" && (
                            <Dropdown.Item id="leave" icon={LogOut} label={t("games.leave")} />
                          )}
                        </Dropdown.Menu>
                      </Dropdown.Popover>
                    </Dropdown.Root>
                  </Table.Cell>
                </Table.Row>
              )}
            </Table.Body>
          </Table>
        </TableCard.Root>
      )}

      <NewGameModal isOpen={creating} onClose={() => setCreating(false)} />
      <ImportGameModal isOpen={importing} onClose={() => setImporting(false)} />
      <ConfirmDialog
        question={
          deleting && {
            title: t("games.deleteTitle"),
            message: t("games.confirmDelete", { title: deleting.title }),
            confirm: t("common.delete"),
            icon: Trash2,
          }
        }
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await remove(deleting);
        }}
      />
      <ConfirmDialog
        question={
          leaving && {
            title: t("games.leaveTitle"),
            message: t("games.confirmLeave", {
              title: leaving.title,
              name: leaving.owner?.name ?? "",
            }),
            confirm: t("games.leave"),
            icon: LogOut,
          }
        }
        onClose={() => setLeaving(null)}
        onConfirm={async () => {
          if (leaving) await leave(leaving);
        }}
      />
    </Page>
  );
}

/** Create a game: a title and either empty hands or a random deal. */
function NewGameModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [deal, setDeal] = useState<"empty" | "random">("empty");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const close = () => {
    setTitle("");
    setDeal("empty");
    setError(null);
    onClose();
  };

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const game = await api.games.create({
        title: title.trim() || t("games.defaultTitle", { date: fmt.date(new Date()) }),
        players: SEAT_KEYS.map((k) => t(`seats.${k}`)),
        hands: deal === "random" ? shuffleDeal() : undefined,
      });
      navigate(`/games/${game.id}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppModal
      isOpen={isOpen}
      onClose={close}
      title={t("games.newTitle")}
      description={t("games.newDescription")}
      icon={deal === "random" ? Shuffle : Plus}
      submitLabel={t("games.create")}
      onSubmit={create}
      busy={busy}
      error={error}
    >
      <Input
        label={t("games.titleLabel")}
        placeholder={t("games.defaultTitle", { date: fmt.date(new Date()) })}
        value={title}
        onChange={setTitle}
        autoFocus
      />
      <RadioGroup
        aria-label={t("games.dealLabel")}
        value={deal}
        onChange={(v) => setDeal(v as "empty" | "random")}
      >
        <RadioButton value="empty" label={t("games.dealEmpty")} hint={t("games.dealEmptyHint")} />
        <RadioButton
          value="random"
          label={t("games.dealRandom")}
          hint={t("games.dealRandomHint")}
        />
      </RadioGroup>
    </AppModal>
  );
}

/** Import a game from a file exported from a game's page: a new private game of yours. */
function ImportGameModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const close = () => {
    setFile(null);
    setError(null);
    onClose();
  };

  async function upload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const game = await api.games.import(file);
      navigate(`/games/${game.id}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppModal
      isOpen={isOpen}
      onClose={close}
      title={t("games.importTitle")}
      description={t("games.importDescription")}
      icon={FileUp}
      submitLabel={t("games.importSubmit")}
      onSubmit={upload}
      submitDisabled={!file}
      busy={busy}
      error={error}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          color="secondary"
          iconLeading={FileArchive}
          onPress={() => fileInput.current?.click()}
        >
          {file ? t("games.importChange") : t("games.importChoose")}
        </Button>
        <span className="min-w-0 truncate text-sm text-tertiary">
          {file
            ? t("games.importFile", { name: file.name, size: fmt.size(file.size) })
            : t("games.importNone")}
        </span>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          setError(null);
          e.target.value = "";
        }}
      />
    </AppModal>
  );
}
