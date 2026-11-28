import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { GameSummary } from "../api/types";
import { SEAT_NAMES } from "../api/types";
import { shuffleDeal } from "../components/HandEditor";

export function GamesPage() {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = () =>
    api.games
      .list()
      .then(setGames)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);

  async function create(ev: FormEvent, dealt: boolean) {
    ev.preventDefault();
    try {
      const game = await api.games.create({
        title: title.trim() || `Game ${new Date().toLocaleDateString()}`,
        hands: dealt ? shuffleDeal() : undefined,
      });
      navigate(`/games/${game.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(g: GameSummary) {
    if (!confirm(`Delete "${g.title}"?`)) return;
    await api.games.remove(g.id);
    void load();
  }

  return (
    <div className="page">
      <h1>Games</h1>
      <form className="row" onSubmit={(e) => create(e, false)}>
        <input
          placeholder="Title of the new game"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit">New empty game</button>
        <button type="button" className="secondary" onClick={(e) => create(e, true)}>
          New with random deal
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      {games === null ? (
        <p className="muted">Loading…</p>
      ) : games.length === 0 ? (
        <p className="muted">No games yet.</p>
      ) : (
        <table className="list">
          <thead>
            <tr>
              <th>Title</th>
              <th>Players</th>
              <th>Opens</th>
              <th>Moves</th>
              <th>Updated</th>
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
                <td>{SEAT_NAMES[g.first_seat]}</td>
                <td>{g.move_count}</td>
                <td className="muted">{new Date(g.updated_at).toLocaleString()}</td>
                <td>
                  <button className="link danger" onClick={() => remove(g)}>
                    delete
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
