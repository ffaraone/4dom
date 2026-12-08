import { FolderOpen, Plus, Shuffle, Trash2, SquareDashed } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Table, TableCard } from "@/components/application/table/table";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { Input } from "@/components/base/input/input";
import { RadioButton, RadioGroup } from "@/components/base/radio-buttons/radio-buttons";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { api } from "../api/client";
import type { GameSummary } from "../api/types";
import { SEAT_KEYS } from "../api/types";
import { AppModal, ConfirmDialog } from "../components/AppModal";
import { shuffleDeal } from "../components/HandEditor";
import { Page, PageHeader } from "../components/PageHeader";
import { errorMessage } from "../i18n/errors";
import { useFormat } from "../i18n/format";

export function GamesPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<GameSummary | null>(null);
  const navigate = useNavigate();

  const load = () => api.games.list().then(setGames).catch(setError);
  useEffect(() => {
    void load();
  }, []);

  async function remove(g: GameSummary) {
    try {
      await api.games.remove(g.id);
      void load();
    } catch (e) {
      setError(e);
    }
  }

  const newButton = (
    <Button iconLeading={Plus} size="md" onPress={() => setCreating(true)}>
      {t("games.new")}
    </Button>
  );

  return (
    <Page>
      <PageHeader title={t("games.title")} description={t("games.subtitle")} actions={newButton} />
      {error ? <p className="text-sm text-error-primary">{errorMessage(error)}</p> : null}

      {games === null ? (
        <p className="text-sm text-tertiary">{t("common.loading")}</p>
      ) : games.length === 0 ? (
        <div className="card flex flex-col items-center gap-4 px-6 py-12 text-center">
          <FeaturedIcon icon={SquareDashed} color="gray" theme="modern" size="lg" />
          <div className="flex flex-col gap-1">
            <p className="text-md font-semibold text-primary">{t("games.empty")}</p>
            <p className="text-sm text-tertiary">{t("games.emptyHint")}</p>
          </div>
          {newButton}
        </div>
      ) : (
        <TableCard.Root size="sm">
          <TableCard.Header
            title={t("games.title")}
            badge={t("games.count", { count: games.length })}
          />
          <Table aria-label={t("games.title")} className="list">
            <Table.Header>
              <Table.Head id="title" isRowHeader label={t("games.columns.title")} />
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
                    <span className="font-medium text-primary">{g.title}</span>
                  </Table.Cell>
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
                            key === "open" ? navigate(`/games/${g.id}`) : setDeleting(g)
                          }
                        >
                          <Dropdown.Item id="open" icon={FolderOpen} label={t("common.open")} />
                          <Dropdown.Item id="delete" icon={Trash2} label={t("common.delete")} />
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
