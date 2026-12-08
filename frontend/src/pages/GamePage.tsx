import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/client";
import type { Game, LayoutSettings, Thinking, Tile } from "../api/types";
import { SEAT_KEYS, THINKING_LEVELS, pairOf, sameTile, tileKey } from "../api/types";
import { HandEditor } from "../components/HandEditor";
import {
  DominoTable,
  PAIR_COLORS,
  THEMES,
  THINKING_COLORS,
  type ThemeName,
} from "../components/Table";
import { DEFAULT_TABLE, layoutLine } from "../domino/layout";
import { distinctMoves, endForTile, nearestEnd } from "../domino/play";
import { downloadPng, downloadSvg } from "../domino/export";
import {
  type GameTab,
  type Visibility,
  effectiveVisibility,
  matchPreset,
  preset,
  visibleHands,
} from "../domino/visibility";
import { errorMessage, translateCode } from "../i18n/errors";
import { useFormat } from "../i18n/format";

type Tab = GameTab;
const TABS: Tab[] = ["setup", "play", "display"];

/** Why the game has no state yet (incomplete setup), in the current language. */
function stateErrorText(game: Game): string | null {
  if (!game.state_error) return null;
  return (
    (game.state_error_code && translateCode(game.state_error_code, game.state_error_params)) ||
    game.state_error
  );
}

export function GamePage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { id = "" } = useParams();
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<Tab>("setup");
  const [selected, setSelected] = useState<Tile | null>(null);
  const [thinking, setThinking] = useState<Thinking>("N");
  const [draft, setDraft] = useState<{
    hands: Tile[][];
    players: string[];
    firstSeat: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  /** show every hand on the Display tab for now, without saving (F2.5) */
  const [reveal, setReveal] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const load = useCallback(async () => {
    try {
      const g = await api.games.get(id);
      setGame(g);
      setDraft({ hands: g.hands, players: g.players, firstSeat: g.first_seat });
      if (g.moves.length > 0 || g.state?.status === "playing")
        setTab((t) => (t === "setup" ? "play" : t));
    } catch (e) {
      setError(e);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // reveal is a moment's look: it ends when the tab or the game changes
  useEffect(() => setReveal(false), [tab, id]);

  const apply = (g: Game) => {
    setGame(g);
    setSelected(null);
    setError(null);
  };

  /** Play a tile or pass with the thinking level currently selected, then reset it to N. */
  const playWith = (move: { tile?: Tile | null; end?: 0 | 1 | null }) =>
    run(async () => {
      // a forced move has no thinking time
      const level = game?.state?.forced ? "N" : thinking;
      const g = await api.games.play(game!.id, { ...move, thinking: level });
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
      setError(e);
    }
  };

  const layout: LayoutSettings = useMemo(() => game?.layout ?? {}, [game]);
  const line = useMemo(() => layoutLine(game?.state?.placed ?? [], layout), [game, layout]);
  const setLayout = (patch: Partial<LayoutSettings>) => {
    if (!game) return;
    const next = { ...layout, ...patch };
    setGame({ ...game, layout: next });
    void api.games.update(game.id, { layout: next }).catch(setError);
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

  if (error && !game) return <p className="error page">{errorMessage(error)}</p>;
  if (!game || !draft) return <p className="muted page">{t("common.loading")}</p>;

  const state = game.state;
  const current = state?.current_seat ?? null;
  const legal = state?.legal_moves ?? [];
  const forced = state?.forced ?? false;
  const forcedMoves = new Set(state?.forced_moves ?? []);
  // the end a tile goes to when it fits both ends and they show the same number
  const preferredEnd = current === null ? 0 : nearestEnd(line, current);
  const options = distinctMoves(legal, state?.ends ?? null, preferredEnd);

  /** A tile clicked in the hand: play it at once unless the user has to pick the end. */
  const pickTile = (tile: Tile | null) => {
    if (!tile) return setSelected(null);
    const end = endForTile(tile, legal, state?.ends ?? null, preferredEnd);
    if (end === undefined) return;
    if (end === null) setSelected(tile);
    else void playWith({ tile, end });
  };
  const table = layout.table ?? DEFAULT_TABLE;
  const slug = game.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  const moveNo = game.moves.length;
  const seatName = (seat: number) => t(`seats.${SEAT_KEYS[seat]}`);
  const seatShort = (seat: number) => t(`seatsShort.${SEAT_KEYS[seat]}`);
  const pairName = (pair: number) =>
    t("game.pair", { a: game.players[pair], b: game.players[pair + 2] });
  const endLabel = (end: number) =>
    t("game.towards", {
      name: game.players[end === 0 ? (game.first_seat + 2) % 4 : game.first_seat],
    });
  const stateError = stateErrorText(game);
  const visible = visibleHands(layout);
  const activePreset = matchPreset(visible);
  const showHands = layout.show_hands ?? true;
  const setVisible = (v: Visibility) => setLayout({ visible_hands: v });
  const moveList = (indexes: number[] | undefined) =>
    indexes?.length ? fmt.list(indexes.map((i) => String(i + 1))) : t("game.display.none");

  return (
    <div className="game-page">
      <header className="game-head">
        <Link to="/" className="muted">
          {t("game.back")}
        </Link>
        <input
          className="title"
          value={game.title}
          onChange={(e) => setGame({ ...game, title: e.target.value })}
          onBlur={() => run(() => api.games.update(game.id, { title: game.title }))}
        />
        <span className="muted small">
          {state
            ? t("game.statusLine", { status: t(`game.status.${state.status}`), move: moveNo })
            : t("game.setupIncomplete")}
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
            visibility={effectiveVisibility(visible, { tab, reveal })}
            interactive={tab === "play" && state?.status === "playing"}
            selected={selected}
            onSelectTile={pickTile}
            onPlay={(tile, end) => playWith({ tile, end })}
            onToggleTurn={toggleTurn}
          />
          {stateError && <p className="warn">{stateError}</p>}
          {error ? <p className="error">{errorMessage(error)}</p> : null}
        </section>

        <aside className="panel">
          <nav className="tabs">
            {TABS.map((name) => (
              <button
                key={name}
                className={tab === name ? "active" : ""}
                onClick={() => setTab(name)}
              >
                {t(`game.tabs.${name}`)}
              </button>
            ))}
          </nav>

          {tab === "setup" && (
            <div className="tab-body">
              {moveNo > 0 ? (
                <p className="warn">
                  <Trans
                    i18nKey="game.setup.frozen"
                    components={{
                      reset: (
                        <button
                          className="link"
                          onClick={() => run(() => api.games.reset(game.id))}
                        />
                      ),
                    }}
                  />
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
                  {saving
                    ? t("game.setup.saving")
                    : dirty
                      ? t("game.setup.save")
                      : t("game.setup.saved")}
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
                    {t("game.setup.discard")}
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === "play" && (
            <div className="tab-body">
              {!state ? (
                <p className="warn">{t("game.play.completeSetup", { reason: stateError })}</p>
              ) : state.status === "finished" && state.result ? (
                <div className="result">
                  <h3>
                    {state.result.kind === "domino"
                      ? t("game.result.domino")
                      : t("game.result.blocked")}
                  </h3>
                  <p>
                    {state.result.winner_pair === null
                      ? t("game.result.tie")
                      : state.result.winner_seat !== null
                        ? t("game.result.winWentOut", {
                            pair: pairName(state.result.winner_pair),
                            count: state.result.points,
                            player: game.players[state.result.winner_seat],
                          })
                        : t("game.result.win", {
                            pair: pairName(state.result.winner_pair),
                            count: state.result.points,
                          })}
                  </p>
                  <ul className="muted small">
                    {state.result.pips_per_seat.map((p, s) => (
                      <li key={s}>
                        {t("game.result.pipsLeft", { player: game.players[s], count: p })}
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
                    <span className="muted">
                      {t("game.play.toPlay", { seat: seatName(current ?? 0) })}
                    </span>
                    {state.ends && (
                      <span className="muted">
                        {" · "}
                        <Trans
                          i18nKey="game.play.openEnds"
                          values={{ a: state.ends[0], b: state.ends[1] }}
                          components={{ b: <b /> }}
                        />
                      </span>
                    )}
                  </p>
                  <div
                    className="thinking-picker"
                    role="radiogroup"
                    aria-label={t("game.play.thinkingAria")}
                  >
                    <span className="muted small">{t("game.play.thinkingTitle")}</span>
                    <div className="seg">
                      {THINKING_LEVELS.map((lvl) => {
                        const on = (forced ? "N" : thinking) === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            className={on ? "on" : ""}
                            disabled={forced}
                            style={
                              on && lvl !== "N" ? { background: THINKING_COLORS[lvl] } : undefined
                            }
                            onClick={() => setThinking(lvl)}
                            title={t(`thinking.${lvl}`)}
                          >
                            <b>{lvl}</b> <span>{t(`thinking.${lvl}`)}</span>
                          </button>
                        );
                      })}
                    </div>
                    {forced && <p className="muted small">{t("game.play.forced")}</p>}
                  </div>
                  {legal.length === 0 ? (
                    <button onClick={() => playWith({ tile: null })}>{t("game.play.pass")}</button>
                  ) : (
                    <>
                      <p className="muted small">{t("game.play.howTo")}</p>
                      <div className="chips">
                        {options.map((m) => (
                          <button
                            key={`${tileKey(m.tile)}-${m.end}`}
                            className={`chip ${selected && sameTile(selected, m.tile) ? "sel" : ""}`}
                            onClick={() => playWith({ tile: m.tile, end: m.end })}
                            title={endLabel(m.end)}
                          >
                            {tileKey(m.tile)}{" "}
                            <span className="muted">
                              {"→ "}
                              {state.ends ? state.ends[m.end] : t("game.play.opening")}
                            </span>
                          </button>
                        ))}
                      </div>
                      {!game.rules.enforce_pass && (
                        <button className="secondary" onClick={() => playWith({ tile: null })}>
                          {t("game.play.passAnyway")}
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
                  {t("game.play.undo")}
                </button>
                <button
                  className="secondary danger"
                  disabled={moveNo === 0}
                  onClick={() =>
                    confirm(t("game.play.confirmReset")) && run(() => api.games.reset(game.id))
                  }
                >
                  {t("game.play.reset")}
                </button>
              </div>
              <h4>{t("game.play.moves")}</h4>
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
                      disabled={forcedMoves.has(i)}
                      title={
                        forcedMoves.has(i)
                          ? t("game.play.forcedHint")
                          : t("game.play.thinkingHint", {
                              level: t(`thinking.${m.thinking ?? "N"}`),
                            })
                      }
                      onClick={() => cycleThinking(i, m.thinking)}
                    >
                      {m.thinking ?? "N"}
                    </button>
                    {seatShort(m.seat)} {m.tile ? tileKey(m.tile) : <i>{t("game.play.passed")}</i>}
                    {m.tile && i > 0 && (
                      <span className="muted" title={endLabel(m.end ?? 0)}>
                        {" → "}
                        {game.players[m.end === 0 ? (game.first_seat + 2) % 4 : game.first_seat]}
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
                {t("game.display.theme")}
                <select
                  value={layout.theme ?? "green"}
                  onChange={(e) => setLayout({ theme: e.target.value as ThemeName })}
                >
                  {(Object.keys(THEMES) as ThemeName[]).map((name) => (
                    <option key={name} value={name}>
                      {t(`game.display.themes.${name}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("game.display.tableWidth", { value: table.w })}
                <input
                  type="range"
                  min={12}
                  max={40}
                  value={table.w}
                  onChange={(e) => setLayout({ table: { ...table, w: Number(e.target.value) } })}
                />
              </label>
              <label>
                {t("game.display.tableHeight", { value: table.h })}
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
                {t("game.display.showHands")}
              </label>
              <fieldset className="visibility" disabled={!showHands}>
                <legend>{t("game.display.visibleHands")}</legend>
                <div className="row wrap">
                  <button
                    className={`secondary ${activePreset?.kind === "all" ? "active" : ""}`}
                    onClick={() => setVisible(preset("all"))}
                  >
                    {t("game.display.presets.all")}
                  </button>
                  <button
                    className={`secondary ${activePreset?.kind === "none" ? "active" : ""}`}
                    onClick={() => setVisible(preset("none"))}
                  >
                    {t("game.display.presets.none")}
                  </button>
                  <select
                    aria-label={t("game.display.presets.view")}
                    value={activePreset?.kind === "seat" ? String(activePreset.seat) : ""}
                    onChange={(e) =>
                      e.target.value !== "" && setVisible(preset("seat", Number(e.target.value)))
                    }
                  >
                    <option value="">{t("game.display.presets.view")}</option>
                    {[0, 1, 2, 3].map((seat) => (
                      <option key={seat} value={seat}>
                        {t("game.display.seatHand", {
                          seat: seatName(seat),
                          name: game.players[seat],
                        })}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t("game.display.presets.pair")}
                    value={activePreset?.kind === "pair" ? String(activePreset.seat) : ""}
                    onChange={(e) =>
                      e.target.value !== "" && setVisible(preset("pair", Number(e.target.value)))
                    }
                  >
                    <option value="">{t("game.display.presets.pair")}</option>
                    {[0, 1].map((pair) => (
                      <option key={pair} value={pair}>
                        {pairName(pair)}
                      </option>
                    ))}
                  </select>
                </div>
                {[0, 1, 2, 3].map((seat) => (
                  <label key={seat} className="check">
                    <input
                      type="checkbox"
                      checked={visible[seat]}
                      onChange={(e) => {
                        const next: Visibility = [...visible];
                        next[seat] = e.target.checked;
                        setVisible(next);
                      }}
                    />
                    {t("game.display.seatHand", {
                      seat: seatName(seat),
                      name: game.players[seat],
                    })}
                  </label>
                ))}
                <p className="muted small">{t("game.display.visibleHelp")}</p>
                <div className="row">
                  <button
                    className="secondary"
                    aria-pressed={reveal}
                    disabled={visible.every(Boolean)}
                    onClick={() => setReveal((r) => !r)}
                  >
                    {reveal ? t("game.display.hide") : t("game.display.reveal")}
                  </button>
                </div>
                {reveal && <p className="muted small">{t("game.display.revealHelp")}</p>}
              </fieldset>
              <label className="check">
                <input
                  type="checkbox"
                  checked={layout.show_labels ?? true}
                  onChange={(e) => setLayout({ show_labels: e.target.checked })}
                />
                {t("game.display.showLabels")}
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={layout.show_numbers ?? false}
                  onChange={(e) => setLayout({ show_numbers: e.target.checked })}
                />
                {t("game.display.showNumbers")}
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={layout.auto_turns ?? true}
                  onChange={(e) => setLayout({ auto_turns: e.target.checked })}
                />
                {t("game.display.autoTurns")}
              </label>
              <p className="muted small">
                <Trans i18nKey="game.display.bendHelp" components={{ b: <b /> }} />
                {layout.forced_turns?.length || layout.no_turns?.length ? (
                  <>
                    {" "}
                    {t("game.display.bends", {
                      forced: moveList(layout.forced_turns),
                      forbidden: moveList(layout.no_turns),
                    })}{" "}
                    <button
                      className="link"
                      onClick={() => setLayout({ forced_turns: [], no_turns: [] })}
                    >
                      {t("game.display.clear")}
                    </button>
                  </>
                ) : null}
              </p>
              <h4>{t("game.display.export")}</h4>
              <div className="row">
                <button
                  onClick={() =>
                    svgRef.current && downloadPng(svgRef.current, `${slug}-move-${moveNo}.png`, 3)
                  }
                >
                  {t("game.display.png")}
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    svgRef.current && downloadSvg(svgRef.current, `${slug}-move-${moveNo}.svg`)
                  }
                >
                  {t("game.display.svg")}
                </button>
              </div>
              <p className="muted small">{t("game.display.exportHelp")}</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
