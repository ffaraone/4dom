import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/client";
import type { Game, LayoutSettings, Thinking, Tile } from "../api/types";
import {
  SEAT_NAMES,
  SEAT_SHORT,
  THINKING_LABELS,
  THINKING_LEVELS,
  pairOf,
  sameTile,
  tileKey,
} from "../api/types";
import { HandEditor } from "../components/HandEditor";
import {
  DominoTable,
  PAIR_COLORS,
  THEMES,
  THINKING_COLORS,
  type ThemeName,
} from "../components/Table";
import { DEFAULT_TABLE } from "../domino/layout";
import { downloadPng, downloadSvg } from "../domino/export";

type Tab = "setup" | "play" | "display";

export function GamePage() {
  const { id = "" } = useParams();
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("setup");
  const [selected, setSelected] = useState<Tile | null>(null);
  const [thinking, setThinking] = useState<Thinking>("N");
  const [draft, setDraft] = useState<{
    hands: Tile[][];
    players: string[];
    firstSeat: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const load = useCallback(async () => {
    try {
      const g = await api.games.get(id);
      setGame(g);
      setDraft({ hands: g.hands, players: g.players, firstSeat: g.first_seat });
      if (g.moves.length > 0 || g.state?.status === "playing")
        setTab((t) => (t === "setup" ? "play" : t));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = (g: Game) => {
    setGame(g);
    setSelected(null);
    setError(null);
  };

  /** Play a tile or pass with the thinking level currently selected, then reset it to N. */
  const playWith = (move: { tile?: Tile | null; end?: 0 | 1 | null }) =>
    run(async () => {
      const g = await api.games.play(game!.id, { ...move, thinking });
      setThinking("N");
      return g;
    });

  const cycleThinking = (index: number, current: Thinking | undefined) => {
    const next =
      THINKING_LEVELS[(THINKING_LEVELS.indexOf(current ?? "N") + 1) % THINKING_LEVELS.length];
    void run(() => api.games.updateMove(game!.id, index + 1, { thinking: next }));
  };

  const run = async (fn: () => Promise<Game>) => {
    try {
      apply(await fn());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const layout: LayoutSettings = useMemo(() => game?.layout ?? {}, [game]);
  const setLayout = (patch: Partial<LayoutSettings>) => {
    if (!game) return;
    const next = { ...layout, ...patch };
    setGame({ ...game, layout: next });
    void api.games.update(game.id, { layout: next }).catch((e) => setError(e.message));
  };

  const dirty =
    !!game &&
    !!draft &&
    (JSON.stringify(draft.hands) !== JSON.stringify(game.hands) ||
      JSON.stringify(draft.players) !== JSON.stringify(game.players) ||
      draft.firstSeat !== game.first_seat);

  async function saveSetup() {
    if (!game || !draft) return;
    setSaving(true);
    await run(() =>
      api.games.update(game.id, {
        hands: draft.hands,
        players: draft.players,
        first_seat: draft.firstSeat,
      }),
    );
    setSaving(false);
  }

  function toggleTurn(index: number) {
    const forced = new Set(layout.forced_turns ?? []);
    const no = new Set(layout.no_turns ?? []);
    // cycle: automatic -> forced turn -> no turn -> automatic
    if (forced.has(index)) {
      forced.delete(index);
      no.add(index);
    } else if (no.has(index)) {
      no.delete(index);
    } else {
      forced.add(index);
    }
    setLayout({
      forced_turns: [...forced].sort((a, b) => a - b),
      no_turns: [...no].sort((a, b) => a - b),
    });
  }

  if (error && !game) return <p className="error page">{error}</p>;
  if (!game || !draft) return <p className="muted page">Loading…</p>;

  const state = game.state;
  const current = state?.current_seat ?? null;
  const legal = state?.legal_moves ?? [];
  const table = layout.table ?? DEFAULT_TABLE;
  const slug = game.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  const moveNo = game.moves.length;

  return (
    <div className="game-page">
      <header className="game-head">
        <Link to="/" className="muted">
          ← games
        </Link>
        <input
          className="title"
          value={game.title}
          onChange={(e) => setGame({ ...game, title: e.target.value })}
          onBlur={() => run(() => api.games.update(game.id, { title: game.title }))}
        />
        <span className="muted small">
          {state ? `${state.status} · move ${moveNo}` : "setup incomplete"}
        </span>
      </header>

      <div className="game-body">
        <section className="board">
          <DominoTable
            ref={svgRef}
            game={
              tab === "setup" && draft
                ? { ...game, hands: draft.hands, players: draft.players }
                : game
            }
            state={tab === "setup" && moveNo === 0 ? null : state}
            layout={layout}
            interactive={tab === "play" && state?.status === "playing"}
            selected={selected}
            onSelectTile={setSelected}
            onPlay={(tile, end) => playWith({ tile, end })}
            onToggleTurn={toggleTurn}
          />
          {game.state_error && <p className="warn">{game.state_error}</p>}
          {error && <p className="error">{error}</p>}
        </section>

        <aside className="panel">
          <nav className="tabs">
            {(["setup", "play", "display"] as Tab[]).map((t) => (
              <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </nav>

          {tab === "setup" && (
            <div className="tab-body">
              {moveNo > 0 ? (
                <p className="warn">
                  Hands and the opening player are frozen while there are moves on the table.{" "}
                  <button className="link" onClick={() => run(() => api.games.reset(game.id))}>
                    Reset the moves
                  </button>{" "}
                  to edit them.
                </p>
              ) : null}
              <HandEditor
                hands={draft.hands}
                players={draft.players}
                firstSeat={draft.firstSeat}
                disabled={moveNo > 0}
                onChange={(n) =>
                  setDraft({
                    hands: n.hands ?? draft.hands,
                    players: n.players ?? draft.players,
                    firstSeat: n.firstSeat ?? draft.firstSeat,
                  })
                }
              />
              <div className="row">
                <button onClick={saveSetup} disabled={!dirty || saving}>
                  {saving ? "Saving…" : dirty ? "Save setup" : "Saved"}
                </button>
                {dirty && (
                  <button
                    className="secondary"
                    onClick={() =>
                      setDraft({
                        hands: game.hands,
                        players: game.players,
                        firstSeat: game.first_seat,
                      })
                    }
                  >
                    Discard
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === "play" && (
            <div className="tab-body">
              {!state ? (
                <p className="warn">Complete the setup first: {game.state_error}</p>
              ) : state.status === "finished" && state.result ? (
                <div className="result">
                  <h3>{state.result.kind === "domino" ? "Domino!" : "Blocked game"}</h3>
                  <p>
                    {state.result.winner_pair === null
                      ? "Tie, nobody scores."
                      : `${pairName(game, state.result.winner_pair)} win ${state.result.points} points` +
                        (state.result.winner_seat !== null
                          ? ` (${game.players[state.result.winner_seat]} went out).`
                          : ".")}
                  </p>
                  <ul className="muted small">
                    {state.result.pips_per_seat.map((p, s) => (
                      <li key={s}>
                        {game.players[s]}: {p} pips left
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <>
                  <p>
                    <b style={{ color: PAIR_COLORS[pairOf(current ?? 0)] }}>
                      {game.players[current ?? 0]}
                    </b>{" "}
                    <span className="muted">({SEAT_NAMES[current ?? 0]}) to play</span>
                    {state.ends && (
                      <span className="muted">
                        {" "}
                        · open ends <b>{state.ends[0]}</b> / <b>{state.ends[1]}</b>
                      </span>
                    )}
                  </p>
                  <div
                    className="thinking-picker"
                    role="radiogroup"
                    aria-label="thinking time of the next move"
                  >
                    <span className="muted small">Thinking time of this move</span>
                    <div className="seg">
                      {THINKING_LEVELS.map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          role="radio"
                          aria-checked={thinking === lvl}
                          className={thinking === lvl ? "on" : ""}
                          style={
                            thinking === lvl && lvl !== "N"
                              ? { background: THINKING_COLORS[lvl] }
                              : undefined
                          }
                          onClick={() => setThinking(lvl)}
                          title={THINKING_LABELS[lvl]}
                        >
                          <b>{lvl}</b> <span>{THINKING_LABELS[lvl]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {legal.length === 0 ? (
                    <button onClick={() => playWith({ tile: null })}>Pass</button>
                  ) : (
                    <>
                      <p className="muted small">
                        Click a tile in the hand, then one of the two highlighted ends on the table.
                        Or pick a move:
                      </p>
                      <div className="chips">
                        {legal.map((m) => (
                          <button
                            key={`${tileKey(m.tile)}-${m.end}`}
                            className={`chip ${selected && sameTile(selected, m.tile) ? "sel" : ""}`}
                            onClick={() => playWith({ tile: m.tile, end: m.end })}
                            title={endLabel(game, m.end)}
                          >
                            {tileKey(m.tile)}{" "}
                            <span className="muted">
                              → {state.ends ? state.ends[m.end] : "open"}
                            </span>
                          </button>
                        ))}
                      </div>
                      {!game.rules.enforce_pass && (
                        <button className="secondary" onClick={() => playWith({ tile: null })}>
                          Pass anyway
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
              <div className="row">
                <button
                  className="secondary"
                  disabled={moveNo === 0}
                  onClick={() => run(() => api.games.undo(game.id))}
                >
                  Undo last move
                </button>
                <button
                  className="secondary danger"
                  disabled={moveNo === 0}
                  onClick={() =>
                    confirm("Remove all moves?") && run(() => api.games.reset(game.id))
                  }
                >
                  Reset
                </button>
              </div>
              <h4>Moves</h4>
              <ol className="moves">
                {game.moves.map((m, i) => (
                  <li key={i}>
                    <span
                      className="pair-dot"
                      style={{ background: PAIR_COLORS[pairOf(m.seat)] }}
                    />
                    <button
                      type="button"
                      className={`tlevel ${m.thinking && m.thinking !== "N" ? "on" : ""}`}
                      style={
                        m.thinking && m.thinking !== "N"
                          ? { background: THINKING_COLORS[m.thinking] }
                          : undefined
                      }
                      title={`thinking: ${THINKING_LABELS[m.thinking ?? "N"]} (click to change)`}
                      onClick={() => cycleThinking(i, m.thinking)}
                    >
                      {m.thinking ?? "N"}
                    </button>
                    {SEAT_SHORT[m.seat]} {m.tile ? tileKey(m.tile) : <i>pass</i>}
                    {m.tile && i > 0 && (
                      <span className="muted" title={endLabel(game, m.end ?? 0)}>
                        {" "}
                        → {game.players[m.end === 0 ? (game.first_seat + 2) % 4 : game.first_seat]}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {tab === "display" && (
            <div className="tab-body">
              <label>
                Theme
                <select
                  value={layout.theme ?? "green"}
                  onChange={(e) => setLayout({ theme: e.target.value as ThemeName })}
                >
                  {Object.keys(THEMES).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Table width (tile widths): {table.w}
                <input
                  type="range"
                  min={12}
                  max={40}
                  value={table.w}
                  onChange={(e) => setLayout({ table: { ...table, w: Number(e.target.value) } })}
                />
              </label>
              <label>
                Table height: {table.h}
                <input
                  type="range"
                  min={8}
                  max={30}
                  value={table.h}
                  onChange={(e) => setLayout({ table: { ...table, h: Number(e.target.value) } })}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={layout.show_hands ?? true}
                  onChange={(e) => setLayout({ show_hands: e.target.checked })}
                />
                show hands around the table
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={layout.show_labels ?? true}
                  onChange={(e) => setLayout({ show_labels: e.target.checked })}
                />
                show player names
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={layout.show_numbers ?? false}
                  onChange={(e) => setLayout({ show_numbers: e.target.checked })}
                />
                number the tiles in order of play
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={layout.auto_turns ?? true}
                  onChange={(e) => setLayout({ auto_turns: e.target.checked })}
                />
                bend the line automatically at the edge (counter-clockwise)
              </label>
              <p className="muted small">
                In the <b>play</b> tab, click a tile on the table to force a bend before it; click
                again to forbid a bend; a third click restores the automatic behaviour.
                {layout.forced_turns?.length || layout.no_turns?.length ? (
                  <>
                    {" "}
                    Forced: {(layout.forced_turns ?? []).map((i) => i + 1).join(", ") || "none"} ·
                    forbidden: {(layout.no_turns ?? []).map((i) => i + 1).join(", ") || "none"}.{" "}
                    <button
                      className="link"
                      onClick={() => setLayout({ forced_turns: [], no_turns: [] })}
                    >
                      clear
                    </button>
                  </>
                ) : null}
              </p>
              <h4>Export</h4>
              <div className="row">
                <button
                  onClick={() =>
                    svgRef.current && downloadPng(svgRef.current, `${slug}-move-${moveNo}.png`, 3)
                  }
                >
                  PNG (3×)
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    svgRef.current && downloadSvg(svgRef.current, `${slug}-move-${moveNo}.svg`)
                  }
                >
                  SVG
                </button>
              </div>
              <p className="muted small">
                The SVG is vector: ideal for print. The PNG is rendered at three times the on-screen
                size.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function pairName(game: Game, pair: number): string {
  return pair === 0
    ? `${game.players[0]} & ${game.players[2]}`
    : `${game.players[1]} & ${game.players[3]}`;
}

function endLabel(game: Game, end: number): string {
  const first = game.first_seat;
  return end === 0 ? `towards ${game.players[(first + 2) % 4]}` : `towards ${game.players[first]}`;
}
