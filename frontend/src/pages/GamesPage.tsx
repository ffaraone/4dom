import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { GameSummary } from "../api/types";
import { SEAT_KEYS } from "../api/types";
import { shuffleDeal } from "../components/HandEditor";
import { errorMessage } from "../i18n/errors";
import { useFormat } from "../i18n/format";

export function GamesPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<unknown>(null);
  const navigate = useNavigate();

  const load = () => api.games.list().then(setGames).catch(setError);
  useEffect(() => {
    void load();
  }, []);

  async function create(ev: FormEvent, dealt: boolean) {
    ev.preventDefault();
    try {
      const game = await api.games.create({
        title: title.trim() || t("games.defaultTitle", { date: fmt.date(new Date()) }),
        players: SEAT_KEYS.map((k) => t(`seats.${k}`)),
        hands: dealt ? shuffleDeal() : undefined,
      });
      navigate(`/games/${game.id}`);
    } catch (e) {
      setError(e);
    }
  }

  async function remove(g: GameSummary) {
    if (!confirm(t("games.confirmDelete", { title: g.title }))) return;
    await api.games.remove(g.id);
    void load();
  }

  return (
    <div className="page">
      <h1>{t("games.title")}</h1>
      <form className="row" onSubmit={(e) => create(e, false)}>
        <input
          placeholder={t("games.newTitlePlaceholder")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit">{t("games.newEmpty")}</button>
        <button type="button" className="secondary" onClick={(e) => create(e, true)}>
          {t("games.newDealt")}
        </button>
      </form>
      {error ? <p className="error">{errorMessage(error)}</p> : null}
      {games === null ? (
        <p className="muted">{t("common.loading")}</p>
      ) : games.length === 0 ? (
        <p className="muted">{t("games.empty")}</p>
      ) : (
        <table className="list">
          <thead>
            <tr>
              <th>{t("games.columns.title")}</th>
              <th>{t("games.columns.players")}</th>
              <th>{t("games.columns.opens")}</th>
              <th>{t("games.columns.moves")}</th>
              <th>{t("games.columns.updated")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {games.map((g) => (
              <tr key={g.id}>
                <td>
                  <Link to={`/games/${g.id}`}>{g.title}</Link>
                </td>
                <td className="muted">{g.players.join(" · ")}</td>
                <td>{t(`seats.${SEAT_KEYS[g.first_seat]}`)}</td>
                <td>{fmt.number(g.move_count)}</td>
                <td className="muted">{fmt.dateTime(g.updated_at)}</td>
                <td>
                  <button className="link danger" onClick={() => remove(g)}>
                    {t("common.delete")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
