import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Award,
  Check,
  Eye,
  FileArchive,
  EyeOff,
  FileCode,
  FileImage,
  RotateCcw,
  Save,
  Share2,
  Copy,
  Globe,
  GlobeLock,
  Undo2,
  Users,
  Lock,
} from "lucide-react";
import { Tabs } from "@/components/application/tabs/tabs";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { NativeSelect } from "@/components/base/select/select-native";
import { cx } from "@/utils/cx";
import { ApiError, api } from "../api/client";
import type { Game, GameState, LayoutSettings, Thinking, Tile } from "../api/types";
import {
  SEAT_KEYS,
  THINKING_LEVELS,
  mayImportExport,
  pairOf,
  sameTile,
  tileKey,
} from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ConfirmDialog } from "../components/AppModal";
import { HandEditor } from "../components/HandEditor";
import { Notice } from "../components/Notice";
import { ReplayPanel } from "../components/ReplayPanel";
import { ResultSummary } from "../components/ResultSummary";
import { ShareDialog } from "../components/ShareDialog";
import { PublicBadge } from "../components/ContentCards";
import { PickBadge } from "../components/PickSeal";
import { PublishDialog } from "../components/PublishDialog";
import { GameAbout } from "../components/GameAbout";
import { PngExportDialog } from "../components/PngExportDialog";
import {
  DominoTable,
  PAIR_COLORS,
  PAIR_TEXT_COLORS,
  type ReplayOverlay,
  THEMES,
  THINKING_COLORS,
  type ThemeName,
} from "../components/Table";
import { cachedLayoutLine, displayLayout, layoutLine } from "../domino/layout";
import { distinctMoves, endForTile, nearestEnd } from "../domino/play";
import { downloadSvg } from "../domino/export";
import { downloadUrl } from "../components/SavedVideos";
import { Tooltip } from "@/components/base/tooltip/tooltip";
import { buildTimeline, parsePosition, replaySettings } from "../domino/playback";
import { flightSlot, snapshots } from "../domino/timeline";
import { useReplayClock } from "../domino/useReplayClock";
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

// the recording view brings the compositor and Mediabunny: loaded when it is opened
const CommentaryStudio = lazy(() => import("../components/CommentaryStudio"));

type Tab = GameTab;
const TABS: Tab[] = ["setup", "play", "display", "replay"];
/** a game the user may only view (shared read-only, or public): its replay, nothing else */
const VIEW_TABS: Tab[] = ["replay"];
const isTab = (name: string | undefined): name is Tab => TABS.includes(name as Tab);
const isStale = (e: unknown) => e instanceof ApiError && e.code === "games.stale";

/** localStorage key of the "pass automatically" choice of the Play tab. */
const AUTO_PASS_KEY = "4dom.autoPass";
const readAutoPass = () => globalThis.localStorage?.getItem(AUTO_PASS_KEY) === "1";
/** localStorage key of the "play single moves automatically" choice (on unless turned off). */
const AUTO_PLAY_KEY = "4dom.autoPlay";
const readAutoPlay = () => globalThis.localStorage?.getItem(AUTO_PLAY_KEY) !== "0";
/** how long a single move waits before it is played by itself, so it can be seen */
const AUTO_PLAY_DELAY = 450;

/** Why the game has no state yet (incomplete setup), in the current language. */
function stateErrorText(game: Game): string | null {
  if (!game.state_error) return null;
  return (
    (game.state_error_code && translateCode(game.state_error_code, game.state_error_params)) ||
    game.state_error
  );
}

type LayoutFlag = "show_labels" | "show_numbers" | "show_players";

/** A yes/no setting of the Display tab, saved with the game's layout. */
function LayoutCheckbox({
  layout,
  field,
  label,
  fallback,
  onChange,
}: {
  layout: LayoutSettings;
  field: LayoutFlag;
  label: string;
  fallback: boolean;
  onChange: (patch: Partial<LayoutSettings>) => void;
}) {
  return (
    <Checkbox
      label={label}
      isSelected={layout[field] ?? fallback}
      onChange={(on) => onChange({ [field]: on })}
    />
  );
}

export function GamePage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { id = "", tab: tabParam } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const { user, setReplay } = useAuth();
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState<unknown>(null);
  /** the tab when the URL names none: Play once the hand has moves */
  const [defaultTab, setDefaultTab] = useState<Tab>("setup");
  const canEdit = game ? game.access !== "view" : true;
  const isOwner = game?.access === "owner";
  const tabs = canEdit ? TABS : VIEW_TABS;
  const tab: Tab = isTab(tabParam) && tabs.includes(tabParam) ? tabParam : defaultTab;
  // the tab is in the URL (/games/:id/replay?move=12); a tab change is not a history step
  const setTab = (name: Tab) => navigate(`/games/${id}/${name}`, { replace: true });
  const [selected, setSelected] = useState<Tile | null>(null);
  const [thinking, setThinking] = useState<Thinking>("N");
  /** pass for the players who hold no tile that fits, without a click */
  const [autoPass, setAutoPassState] = useState(readAutoPass);
  /** play the move of a player who has a single possible one, without a click */
  const [autoPlay, setAutoPlayState] = useState(readAutoPlay);
  /** a move is on its way to the server: no automatic move meanwhile */
  const sending = useRef(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [draft, setDraft] = useState<{
    hands: Tile[][];
    players: string[];
    firstSeat: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  /** show every hand on the Display tab for now, without saving (F2.5) */
  const [reveal, setReveal] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [copying, setCopying] = useState(false);
  /** an admin unpublishing someone else's game (moderation) */
  const [moderating, setModerating] = useState(false);
  /** the commentary recording view (F4.7) is open in place of the table */
  const [studio, setStudio] = useState(false);
  /** recording, or holding a recording not saved yet */
  const [studioBusy, setStudioBusy] = useState(false);
  const [videosVersion, setVideosVersion] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);

  const load = useCallback(async () => {
    try {
      const g = await api.games.get(id);
      setGame(g);
      setDraft({ hands: g.hands, players: g.players, firstSeat: g.first_seat });
      if (g.access === "view") setDefaultTab("replay");
      else if (g.moves.length > 0 || g.state?.status === "playing") setDefaultTab("play");
    } catch (e) {
      setError(e);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // a viewer has only the Replay tab: a link to another one opens it instead
  useEffect(() => {
    if (game && isTab(tabParam) && !tabs.includes(tabParam))
      navigate(`/games/${id}/${defaultTab}`, { replace: true });
  }, [game, tabParam, tabs, defaultTab, id, navigate]);

  // reveal is a moment's look: it ends when the tab or the game changes
  useEffect(() => setReveal(false), [tab, id]);
  useEffect(() => setStudio(false), [id]);

  // leaving the page would lose the recording
  useEffect(() => {
    if (!studioBusy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [studioBusy]);
  const closeStudio = useCallback(() => {
    setStudio(false);
    setStudioBusy(false);
  }, []);
  const savedVideo = useCallback(() => setVideosVersion((v) => v + 1), []);

  // replay (F3): one snapshot per position, a timeline and a clock over it
  const settings = useMemo(() => replaySettings(user?.replay), [user?.replay]);
  const moves = game?.moves;
  const timeline = useMemo(() => buildTimeline(moves ?? [], settings), [moves, settings]);
  const snaps = useMemo(() => (game ? snapshots(game) : []), [game]);
  const clock = useReplayClock(timeline);
  const { pause, goTo } = clock;
  const { position } = clock.frame;

  // the first time the replay is shown for this game, open it at ?move= (F3.8)
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (tab !== "replay" || !game || opened.current === game.id) return;
    opened.current = game.id;
    goTo(parsePosition(search.get("move"), game.moves.length));
  }, [tab, game, search, goTo]);

  // ?move= follows the position while paused, so the address can be shared
  useEffect(() => {
    if (tab !== "replay" || clock.playing || opened.current !== id) return;
    if (search.get("move") !== String(position))
      setSearch({ move: String(position) }, { replace: true });
  }, [tab, clock.playing, position, search, setSearch, id]);

  // while a player thinks, lay out the table after their move, so it is ready when it lands
  const nextPlaced = tab === "replay" ? snaps[position + 1]?.placed : undefined;
  const gameLayout = useMemo(() => game && displayLayout(game.layout), [game]);
  useEffect(() => {
    if (!nextPlaced || !gameLayout) return;
    const id = setTimeout(() => cachedLayoutLine(nextPlaced, gameLayout), 0);
    return () => clearTimeout(id);
  }, [nextPlaced, gameLayout]);

  // playback stops when the replay is not on screen
  useEffect(() => {
    if (tab !== "replay") pause();
  }, [tab, pause]);

  const apply = (g: Game) => {
    setGame(g);
    setSelected(null);
    setError(null);
  };

  /** Play a tile or pass with the thinking level currently selected, then reset it to N. */
  const playWith = (move: { tile?: Tile | null; end?: 0 | 1 | null }, auto = autoPass) =>
    run(async () => {
      // a forced move has no thinking time
      const level = game?.state?.forced ? "N" : thinking;
      const g = await api.games.play(game!.id, {
        ...move,
        thinking: level,
        auto_pass: auto,
        expected_moves: game!.moves.length,
      });
      setThinking("N");
      return g;
    });

  /** A private copy of this game (F8.17), opened at once. */
  const copyGame = async () => {
    if (!game) return;
    setCopying(true);
    try {
      const copy = await api.games.copy(game.id);
      navigate(`/games/${copy.id}`);
    } catch (e) {
      setError(e);
    } finally {
      setCopying(false);
    }
  };

  /** the share dialog changed who has the game: count them again for the header */
  const closeSharing = () => {
    setSharing(false);
    void api.games
      .get(id)
      .then((g) => setGame((cur) => cur && { ...cur, shared_count: g.shared_count }))
      .catch(() => undefined);
  };

  const setAutoPass = (on: boolean) => {
    setAutoPassState(on);
    globalThis.localStorage?.setItem(AUTO_PASS_KEY, on ? "1" : "0");
    // the player to move may be stuck already: pass for them now
    const st = game?.state;
    if (on && st?.status === "playing" && st.ends && st.legal_moves.length === 0)
      void playWith({ tile: null }, true);
  };

  const cycleThinking = (index: number, current: Thinking | undefined) => {
    const next =
      THINKING_LEVELS[(THINKING_LEVELS.indexOf(current ?? "N") + 1) % THINKING_LEVELS.length];
    void run(() => api.games.updateMove(game!.id, index + 1, { thinking: next }));
  };

  const run = async (fn: () => Promise<Game>) => {
    sending.current = true;
    try {
      apply(await fn());
    } catch (e) {
      // someone else changed the game meanwhile (F8.6): show what it is now
      if (isStale(e)) await load();
      setError(e);
    } finally {
      sending.current = false;
    }
  };

  const setAutoPlay = (on: boolean) => {
    setAutoPlayState(on);
    globalThis.localStorage?.setItem(AUTO_PLAY_KEY, on ? "1" : "0");
  };

  const layout: LayoutSettings = useMemo(() => displayLayout(game?.layout ?? {}), [game]);
  const line = useMemo(() => layoutLine(game?.state?.placed ?? [], layout), [game, layout]);

  // the single possible move of the player to move (one tile, one place), if any
  const onlyMove = useMemo(() => {
    const st = game?.state;
    if (!st || st.status !== "playing" || !st.forced || st.current_seat === null) return null;
    const moves = distinctMoves(st.legal_moves, st.ends, nearestEnd(line, st.current_seat));
    return moves.length === 1 ? moves[0] : null;
  }, [game, line]);

  // ... is played by itself on the Play tab, after a moment
  const autoMove = autoPlay && canEdit && tab === "play" ? onlyMove : null;
  useEffect(() => {
    if (!autoMove) return;
    const timer = setTimeout(() => {
      if (!sending.current) void playWith({ tile: autoMove.tile, end: autoMove.end });
    }, AUTO_PLAY_DELAY);
    return () => clearTimeout(timer);
    // playWith reads the current game: a new game is a new effect anyway
  }, [autoMove]);
  const setLayout = (patch: Partial<LayoutSettings>) => {
    if (!game) return;
    const next = { ...layout, ...patch };
    setGame({ ...game, layout: next });
    // a viewer's display choices are theirs alone, for this visit (F8.2)
    if (game.access !== "view") void api.games.update(game.id, { layout: next }).catch(setError);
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

  if (error && !game)
    return (
      <div className="mx-auto max-w-6xl p-6">
        <Notice tone="error">{errorMessage(error)}</Notice>
      </div>
    );
  if (!game || !draft)
    return <p className="mx-auto max-w-6xl p-6 text-sm text-tertiary">{t("common.loading")}</p>;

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
  const setVisible = (v: Visibility) => setLayout({ visible_hands: v });
  const visibility = effectiveVisibility(visible, { tab, reveal });

  // what the Replay tab draws: the snapshot, and the move being made over it
  let replayState: GameState | null = null;
  let overlay: ReplayOverlay | undefined;
  if (tab === "replay") {
    const seg = clock.frame.segment;
    replayState = snaps[position] ?? null;
    if (seg && replayState) {
      const m = game.moves[seg.move];
      if (seg.phase === "think") overlay = { thinking: { seat: m.seat } };
      else if (snaps[position + 1]) {
        // the table after the move, with the mover still marked as the one to play
        replayState = { ...snaps[position + 1]!, current_seat: m.seat };
        const len = seg.end - seg.start;
        overlay = m.tile
          ? {
              flying: {
                index: seg.move,
                seat: m.seat,
                ...flightSlot(snaps[position]!.hands[m.seat], m.tile, visibility[m.seat]),
                duration: len,
                elapsed: clock.frame.progress * len,
                paused: !clock.playing,
                id: clock.version,
              },
            }
          : { pass: { seat: m.seat } };
      }
    }
  }
  const moveList = (indexes: number[] | undefined) =>
    indexes?.length ? fmt.list(indexes.map((i) => String(i + 1))) : t("game.display.none");

  const sectionTitle = "text-sm font-semibold text-primary";

  return (
    <main className="game-page mx-auto w-full max-w-[1600px] px-4 pt-4 pb-8 sm:px-6">
      <header className="mb-4 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            color="tertiary"
            size="sm"
            iconLeading={ArrowLeft}
            href="/"
            aria-label={t("game.back")}
          />
          {canEdit ? (
            <input
              className="title [field-sizing:content] max-w-full min-w-48 rounded-lg bg-transparent px-2 py-1 text-xl font-semibold text-primary outline-none hover:bg-primary focus:bg-primary focus:ring-2 focus:ring-brand md:max-w-[40rem]"
              aria-label={t("game.titleLabel")}
              value={game.title}
              onChange={(e) => setGame({ ...game, title: e.target.value })}
              onBlur={() => run(() => api.games.update(game.id, { title: game.title }))}
            />
          ) : (
            <h1 className="title px-2 py-1 text-xl font-semibold text-primary">{game.title}</h1>
          )}
          <span className="flex flex-1 justify-end gap-2">
            {/* a copy is for the game's editors, not for anyone who can see it */}
            {!isOwner && canEdit && (
              <Button
                color="secondary"
                size="sm"
                iconLeading={Copy}
                isLoading={copying}
                onPress={() => void copyGame()}
              >
                {t("game.copy")}
              </Button>
            )}
            {isOwner && (
              <Button
                color="secondary"
                size="sm"
                iconLeading={Globe}
                onPress={() => setPublishing(true)}
              >
                {t("publish.button")}
              </Button>
            )}
            {!isOwner && game.can_unpublish && (
              <Button
                color="secondary"
                size="sm"
                iconLeading={GlobeLock}
                onPress={() => setModerating(true)}
              >
                {t("moderation.unpublish")}
              </Button>
            )}
            {/* admins pick public games they do not author, and take picks back */}
            {(game.can_pick || game.can_unpick) && (
              <Button
                color="secondary"
                size="sm"
                iconLeading={Award}
                onPress={() => void run(() => api.games.pick(game.id, !game.can_unpick))}
              >
                {game.can_unpick ? t("picks.remove") : t("picks.add")}
              </Button>
            )}
            {/* the owner (once an admin allowed it) or an admin: the file holds the game and
                every video of it */}
            {mayImportExport(user) && (isOwner || user?.role === "admin") && (
              <Tooltip title={t("game.exportHint")} placement="bottom">
                <Button
                  color="secondary"
                  size="sm"
                  iconLeading={FileArchive}
                  onPress={() => downloadUrl(api.games.exportUrl(game.id))}
                >
                  {t("game.export")}
                </Button>
              </Tooltip>
            )}
            {isOwner && (
              <Button
                color="secondary"
                size="sm"
                iconLeading={Share2}
                onPress={() => setSharing(true)}
              >
                {t("share.button")}
              </Button>
            )}
          </span>
        </div>
        {/* how the game stands, under its title */}
        <div className="flex flex-wrap items-center gap-2 pl-11">
          {state ? (
            <Badge
              type="pill-color"
              size="sm"
              color={
                state.status === "finished"
                  ? "success"
                  : state.status === "playing"
                    ? "brand"
                    : "gray"
              }
            >
              {t("game.statusLine", { status: t(`game.status.${state.status}`), move: moveNo })}
            </Badge>
          ) : (
            <Badge type="pill-color" size="sm" color="warning">
              {t("game.setupIncomplete")}
            </Badge>
          )}
          {game.owner && game.owner.id !== user?.id && (
            <Badge type="pill-color" size="sm" color="gray">
              {t(
                `game.ownedBy.${game.access === "view" && (game.audience === "public" || user?.role === "admin") ? "public" : game.access}`,
                { name: game.owner.name },
              )}
            </Badge>
          )}
          {/* who else has it: only its owner knows */}
          {isOwner &&
            (game.shared_count > 0 ? (
              <Badge type="pill-color" size="sm" color="indigo">
                <span className="flex items-center gap-1">
                  <Users className="size-3" aria-hidden />
                  {t("game.shared", { count: game.shared_count })}
                </span>
              </Badge>
            ) : (
              game.audience !== "public" && (
                <Badge type="pill-color" size="sm" color="gray">
                  <span className="flex items-center gap-1">
                    <Lock className="size-3" aria-hidden />
                    {t("game.notShared")}
                  </span>
                </Badge>
              )
            ))}
          {game.audience === "public" && <PublicBadge size="sm" />}
          {game.pick && <PickBadge />}
          {game.copied_from && (
            <Button color="link-gray" size="sm" href={`/games/${game.copied_from.id}`}>
              {t("game.copiedFrom", { title: game.copied_from.title })}
            </Button>
          )}
        </div>
      </header>

      <div className="game-body">
        <div className="flex min-w-0 flex-col gap-5">
          <section className="board card flex flex-col gap-3 p-3">
            {tab === "replay" && studio && state ? (
              <Suspense fallback={<p className="text-sm text-tertiary">{t("common.loading")}</p>}>
                <CommentaryStudio
                  game={game}
                  layout={layout}
                  timeline={timeline}
                  snaps={snaps}
                  clock={clock}
                  visibility={visible}
                  reveal={reveal && !visible.every(Boolean)}
                  onClose={closeStudio}
                  onSaved={savedVideo}
                  onBusy={setStudioBusy}
                />
              </Suspense>
            ) : (
              <DominoTable
                ref={svgRef}
                game={
                  tab === "setup" && draft
                    ? { ...game, hands: draft.hands, players: draft.players }
                    : game
                }
                state={
                  tab === "replay" ? replayState : tab === "setup" && moveNo === 0 ? null : state
                }
                layout={layout}
                visibility={visibility}
                replay={overlay}
                interactive={tab === "play" && state?.status === "playing"}
                selected={selected}
                onSelectTile={pickTile}
                onPlay={(tile, end) => playWith({ tile, end })}
                onToggleTurn={toggleTurn}
              />
            )}
            {stateError && <Notice>{stateError}</Notice>}
            {error ? <Notice tone="error">{errorMessage(error)}</Notice> : null}
          </section>
          <GameAbout game={game} canEdit={canEdit} onSaved={apply} />
        </div>

        <aside className="panel card overflow-hidden">
          <Tabs
            selectedKey={tab}
            onSelectionChange={(key) => setTab(key as Tab)}
            // the replay drives the recording: the other tabs wait until it is closed
            disabledKeys={studio ? tabs.filter((name) => name !== "replay") : []}
          >
            <Tabs.List
              type="underline"
              size="sm"
              fullWidth
              aria-label={t("game.tabsLabel")}
              className="tabs px-4 pt-3"
            >
              {tabs.map((name) => (
                <Tabs.Item key={name} id={name} label={t(`game.tabs.${name}`)} />
              ))}
            </Tabs.List>

            <Tabs.Panel id="setup" className="tab-body flex flex-col gap-4">
              {moveNo > 0 ? (
                <Notice>
                  <Trans
                    i18nKey="game.setup.frozen"
                    components={{
                      reset: (
                        <button
                          type="button"
                          className="cursor-pointer font-semibold text-brand-secondary underline"
                          onClick={() => run(() => api.games.reset(game.id, moveNo))}
                        />
                      ),
                    }}
                  />
                </Notice>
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
              <div className="flex gap-3">
                <Button
                  iconLeading={dirty ? Save : Check}
                  onPress={saveSetup}
                  isDisabled={!dirty || saving}
                  isLoading={saving}
                  showTextWhileLoading
                >
                  {saving
                    ? t("game.setup.saving")
                    : dirty
                      ? t("game.setup.save")
                      : t("game.setup.saved")}
                </Button>
                {dirty && (
                  <Button
                    color="secondary"
                    onPress={() =>
                      setDraft({
                        hands: game.hands,
                        players: game.players,
                        firstSeat: game.first_seat,
                      })
                    }
                  >
                    {t("game.setup.discard")}
                  </Button>
                )}
              </div>
            </Tabs.Panel>

            <Tabs.Panel id="play" className="tab-body flex flex-col gap-4">
              {!state ? (
                <Notice>{t("game.play.completeSetup", { reason: stateError })}</Notice>
              ) : state.status === "finished" && state.result ? (
                <ResultSummary result={state.result} players={game.players} />
              ) : (
                <>
                  <p className="text-sm text-secondary">
                    <b
                      className="text-md"
                      style={{ color: PAIR_TEXT_COLORS[pairOf(current ?? 0)] }}
                    >
                      {game.players[current ?? 0]}
                    </b>{" "}
                    <span className="text-tertiary">
                      {t("game.play.toPlay", { seat: seatName(current ?? 0) })}
                    </span>
                    {state.ends && (
                      <span className="text-tertiary">
                        {" · "}
                        <Trans
                          i18nKey="game.play.openEnds"
                          values={{ a: state.ends[0], b: state.ends[1] }}
                          components={{ b: <b className="text-primary" /> }}
                        />
                      </span>
                    )}
                  </p>
                  <div
                    className="thinking-picker flex flex-col gap-1.5"
                    role="radiogroup"
                    aria-label={t("game.play.thinkingAria")}
                  >
                    <span className={sectionTitle}>{t("game.play.thinkingTitle")}</span>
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
                    {forced && <p className="text-xs text-tertiary">{t("game.play.forced")}</p>}
                  </div>
                  {legal.length === 0 ? (
                    <Button size="md" onPress={() => playWith({ tile: null })}>
                      {t("game.play.pass")}
                    </Button>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <p className="text-xs text-tertiary">{t("game.play.howTo")}</p>
                      <div className="chips flex flex-wrap gap-2">
                        {options.map((m) => (
                          <Button
                            key={`${tileKey(m.tile)}-${m.end}`}
                            color="secondary"
                            size="sm"
                            className={cx(
                              "chip",
                              selected && sameTile(selected, m.tile) && "ring-2 ring-brand",
                            )}
                            onPress={() => playWith({ tile: m.tile, end: m.end })}
                            aria-label={`${tileKey(m.tile)} ${endLabel(m.end)}`}
                          >
                            {tileKey(m.tile)}{" "}
                            <span className="font-normal text-tertiary">
                              {"→ "}
                              {state.ends ? state.ends[m.end] : t("game.play.opening")}
                            </span>
                          </Button>
                        ))}
                      </div>
                      {!game.rules.enforce_pass && (
                        <Button
                          color="secondary"
                          size="sm"
                          className="self-start"
                          onPress={() => playWith({ tile: null })}
                        >
                          {t("game.play.passAnyway")}
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
              {state && (
                <>
                  <Checkbox
                    label={t("game.play.autoPlay")}
                    hint={t("game.play.autoPlayHint")}
                    isSelected={autoPlay}
                    onChange={setAutoPlay}
                  />
                  <Checkbox
                    label={t("game.play.autoPass")}
                    hint={t("game.play.autoPassHint")}
                    isSelected={autoPass}
                    onChange={setAutoPass}
                  />
                </>
              )}
              <div className="flex gap-3">
                <Button
                  color="secondary"
                  size="sm"
                  iconLeading={Undo2}
                  isDisabled={moveNo === 0}
                  onPress={() =>
                    run(() => api.games.undo(game.id, { pass: autoPass, play: autoPlay }, moveNo))
                  }
                >
                  {t("game.play.undo")}
                </Button>
                <Button
                  color="secondary-destructive"
                  size="sm"
                  iconLeading={RotateCcw}
                  isDisabled={moveNo === 0}
                  onPress={() => setConfirmReset(true)}
                >
                  {t("game.play.reset")}
                </Button>
              </div>
              <div className="flex flex-col gap-2">
                <h4 className={sectionTitle}>{t("game.play.moves")}</h4>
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
                      {seatShort(m.seat)}{" "}
                      {m.tile ? (
                        <span className="font-medium text-primary">{tileKey(m.tile)}</span>
                      ) : (
                        <i>{t("game.play.passed")}</i>
                      )}
                      {m.tile && i > 0 && (
                        <span className="text-tertiary" title={endLabel(m.end ?? 0)}>
                          {" → "}
                          {game.players[m.end === 0 ? (game.first_seat + 2) % 4 : game.first_seat]}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </Tabs.Panel>

            <Tabs.Panel id="replay">
              {state ? (
                <ReplayPanel
                  game={game}
                  clock={clock}
                  settings={settings}
                  onSettings={setReplay}
                  reveal={visible.every(Boolean) ? null : reveal}
                  onReveal={() => setReveal((r) => !r)}
                  layout={layout}
                  savedVisibility={visible}
                  onRecord={canEdit ? () => setStudio(true) : undefined}
                  studioOpen={studio}
                  videosVersion={videosVersion}
                />
              ) : (
                <div className="tab-body">
                  <Notice>{t("game.play.completeSetup", { reason: stateError })}</Notice>
                </div>
              )}
            </Tabs.Panel>

            <Tabs.Panel id="display" className="tab-body flex flex-col gap-5">
              <NativeSelect
                label={t("game.display.theme")}
                value={layout.theme ?? "green"}
                onChange={(e) => setLayout({ theme: e.target.value as ThemeName })}
                options={(Object.keys(THEMES) as ThemeName[]).map((name) => ({
                  value: name,
                  label: t(`game.display.themes.${name}`),
                }))}
              />
              <fieldset className="visibility flex flex-col gap-3 rounded-lg p-3 ring-1 ring-secondary ring-inset">
                <legend className="px-1 text-sm font-semibold text-primary">
                  {t("game.display.visibleHands")}
                </legend>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    color={activePreset?.kind === "all" ? "primary" : "secondary"}
                    onPress={() => setVisible(preset("all"))}
                  >
                    {t("game.display.presets.all")}
                  </Button>
                  <Button
                    size="sm"
                    color={activePreset?.kind === "none" ? "primary" : "secondary"}
                    onPress={() => setVisible(preset("none"))}
                  >
                    {t("game.display.presets.none")}
                  </Button>
                  <NativeSelect
                    size="sm"
                    className="w-auto"
                    aria-label={t("game.display.presets.view")}
                    value={activePreset?.kind === "seat" ? String(activePreset.seat) : ""}
                    onChange={(e) =>
                      e.target.value !== "" && setVisible(preset("seat", Number(e.target.value)))
                    }
                    options={[
                      { value: "", label: t("game.display.presets.view") },
                      ...[0, 1, 2, 3].map((seat) => ({
                        value: String(seat),
                        label: t("game.display.seatHand", {
                          seat: seatName(seat),
                          name: game.players[seat],
                        }),
                      })),
                    ]}
                  />
                  <NativeSelect
                    size="sm"
                    className="w-auto"
                    aria-label={t("game.display.presets.pair")}
                    value={activePreset?.kind === "pair" ? String(activePreset.seat) : ""}
                    onChange={(e) =>
                      e.target.value !== "" && setVisible(preset("pair", Number(e.target.value)))
                    }
                    options={[
                      { value: "", label: t("game.display.presets.pair") },
                      ...[0, 1].map((pair) => ({ value: String(pair), label: pairName(pair) })),
                    ]}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[0, 1, 2, 3].map((seat) => (
                    <Checkbox
                      key={seat}
                      isSelected={visible[seat]}
                      onChange={(on) => {
                        const next: Visibility = [...visible];
                        next[seat] = on;
                        setVisible(next);
                      }}
                      label={t("game.display.seatHand", {
                        seat: seatName(seat),
                        name: game.players[seat],
                      })}
                    />
                  ))}
                </div>
                <p className="text-xs text-tertiary">{t("game.display.visibleHelp")}</p>
                <Button
                  color="secondary"
                  size="sm"
                  className="self-start"
                  iconLeading={reveal ? EyeOff : Eye}
                  aria-pressed={reveal}
                  isDisabled={visible.every(Boolean)}
                  onPress={() => setReveal((r) => !r)}
                >
                  {reveal ? t("game.display.hide") : t("game.display.reveal")}
                </Button>
                {reveal && <p className="text-xs text-tertiary">{t("game.display.revealHelp")}</p>}
              </fieldset>
              <LayoutCheckbox
                layout={layout}
                field="show_labels"
                label={t("game.display.showLabels")}
                fallback={true}
                onChange={setLayout}
              />
              <LayoutCheckbox
                layout={layout}
                field="show_numbers"
                label={t("game.display.showNumbers")}
                fallback={true}
                onChange={setLayout}
              />
              <LayoutCheckbox
                layout={layout}
                field="show_players"
                label={t("game.display.showPlayers")}
                fallback={false}
                onChange={setLayout}
              />
              <p className="text-xs text-tertiary">
                <Trans i18nKey="game.display.bendHelp" components={{ b: <b /> }} />
                {layout.forced_turns?.length || layout.no_turns?.length ? (
                  <>
                    {" "}
                    {t("game.display.bends", {
                      forced: moveList(layout.forced_turns),
                      forbidden: moveList(layout.no_turns),
                    })}{" "}
                    <Button
                      color="link-color"
                      size="sm"
                      className="text-xs"
                      onPress={() => setLayout({ forced_turns: [], no_turns: [] })}
                    >
                      {t("game.display.clear")}
                    </Button>
                  </>
                ) : null}
              </p>
              <div className="flex flex-col gap-2 border-t border-secondary pt-4">
                <h4 className={sectionTitle}>{t("game.display.export")}</h4>
                <div className="flex gap-3">
                  <Button size="sm" iconLeading={FileImage} onPress={() => setExportingPng(true)}>
                    {t("game.display.png")}
                  </Button>
                  <Button
                    color="secondary"
                    size="sm"
                    iconLeading={FileCode}
                    onPress={() =>
                      svgRef.current && downloadSvg(svgRef.current, `${slug}-move-${moveNo}.svg`)
                    }
                  >
                    {t("game.display.svg")}
                  </Button>
                </div>
                <p className="text-xs text-tertiary">{t("game.display.exportHelp")}</p>
              </div>
            </Tabs.Panel>
          </Tabs>
        </aside>
      </div>

      <ConfirmDialog
        question={
          confirmReset
            ? {
                title: t("game.play.resetTitle"),
                message: t("game.play.confirmReset"),
                confirm: t("game.play.reset"),
                icon: RotateCcw,
              }
            : null
        }
        onClose={() => setConfirmReset(false)}
        onConfirm={() => run(() => api.games.reset(game.id, moveNo))}
      />
      <ConfirmDialog
        question={
          moderating
            ? {
                title: t("moderation.unpublishGameTitle"),
                message: t("moderation.unpublishGame", { title: game.title }),
                confirm: t("moderation.unpublish"),
                icon: GlobeLock,
              }
            : null
        }
        onClose={() => setModerating(false)}
        onConfirm={() => run(() => api.games.update(game.id, { audience: "private" }))}
      />
      <PngExportDialog
        isOpen={exportingPng}
        onClose={() => setExportingPng(false)}
        svg={() => svgRef.current}
        filename={`${slug}-move-${moveNo}.png`}
      />
      {isOwner && <ShareDialog game={game} isOpen={sharing} onClose={closeSharing} />}
      {isOwner && (
        <PublishDialog
          game={game}
          isOpen={publishing}
          onClose={() => setPublishing(false)}
          onDone={(saved, videosChanged) => {
            apply(saved);
            if (videosChanged) savedVideo();
          }}
        />
      )}
    </main>
  );
}
