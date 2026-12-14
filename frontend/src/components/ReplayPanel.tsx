/** The Replay tab's panel (F3): transport, scrubber, what is happening, speed and timing. */
import {
  Check,
  ChevronDown,
  Clapperboard,
  Eye,
  EyeOff,
  Link,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Video as VideoIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { useTranslation } from "react-i18next";
import type { Game, LayoutSettings, ReplaySettings, Thinking } from "../api/types";
import { SPEEDS, THINKING_LEVELS, pairOf } from "../api/types";
import { describeMove, playerName } from "../domino/describe";
import {
  DEFAULT_REPLAY,
  MAX_DURATION,
  MOVE_TIME_RANGE,
  type Segment,
  replaySettings,
} from "../domino/playback";
import type { ReplayClock } from "../domino/useReplayClock";
import {
  type CommentarySupport,
  type ExportSupport,
  commentarySupport,
  exportSupport,
} from "../domino/video/capabilities";
import type { Visibility } from "../domino/visibility";
import { useFormat } from "../i18n/format";
import { ResultSummary } from "./ResultSummary";
import { SavedVideos } from "./SavedVideos";
import { PAIR_COLORS, THINKING_COLORS } from "./Table";
import { VideoExportDialog } from "./VideoExportDialog";

interface Props {
  game: Game;
  clock: ReplayClock;
  settings: ReplaySettings;
  onSettings: (next: ReplaySettings) => void;
  /** null when every hand is face up already (nothing to reveal) */
  reveal: boolean | null;
  onReveal: () => void;
  /** for the video export (F4): the game's layout and its saved hand visibility */
  layout: LayoutSettings;
  savedVisibility: Visibility;
  /** open the recording view (F4.7) in place of the table; none for a viewer, who may
   * only watch and download the saved videos */
  onRecord?: () => void;
  /** the recording view is open: no second video meanwhile */
  studioOpen: boolean;
  /** bumps when a video is saved elsewhere (a commentary): the list reloads */
  videosVersion: number;
}

/** Elements whose own keys win over the replay shortcuts. */
function ownsKey(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    // the scrubber moves with the arrows, Home and End by itself; space still plays
    return (target as HTMLInputElement).type !== "range" || key !== " ";
  }
  // space activates the focused button, as everywhere else
  return key === " " && (tag === "BUTTON" || tag === "SUMMARY" || tag === "A");
}

const ICONS = {
  start: SkipBack,
  back: StepBack,
  play: Play,
  pause: Pause,
  forward: StepForward,
  end: SkipForward,
};
type IconName = keyof typeof ICONS;

export function ReplayPanel({
  game,
  clock,
  settings,
  onSettings,
  reveal,
  onReveal,
  layout,
  savedVisibility,
  onRecord,
  studioOpen,
  videosVersion,
}: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { frame, playing } = clock;
  const n = game.moves.length;
  const position = frame.position;
  const seg = frame.segment;
  const final = game.state;
  const [copied, setCopied] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [savedVersion, setSavedVersion] = useState(0);
  const [support, setSupport] = useState<ExportSupport | null>(null);
  const [commentary, setCommentary] = useState<CommentarySupport | null>(null);
  const canMake = onRecord !== undefined;
  useEffect(() => {
    if (!canMake) return;
    let live = true;
    void exportSupport().then((s) => live && setSupport(s));
    void commentarySupport().then((s) => live && setCommentary(s));
    return () => {
      live = false;
    };
  }, [canMake]);

  const name = (seat: number) => playerName(game, seat, t);
  const describe = (i: number) => describeMove(game, i, t);

  // keyboard (F3.6), only while this panel is shown
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || ownsKey(e.target, e.key)) return;
      const actions: Record<string, () => void> = {
        " ": clock.toggle,
        ArrowLeft: () => clock.step(-1),
        ArrowRight: () => clock.step(1),
        Home: () => clock.goTo(0),
        End: () => clock.goTo(n),
        r: () => reveal !== null && onReveal(),
        R: () => reveal !== null && onReveal(),
      };
      const action = actions[e.key];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clock, n, reveal, onReveal]);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(id);
  }, [copied]);

  const copyLink = () =>
    void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true));

  const set = (patch: Partial<ReplaySettings>) =>
    onSettings(replaySettings({ ...settings, ...patch }));
  const setDuration = (lvl: Thinking, value: number) =>
    set({ durations: { ...settings.durations, [lvl]: value } });

  const transport: { icon: IconName; label: string; run: () => void; disabled: boolean }[] = [
    { icon: "start", label: t("game.replay.start"), run: () => clock.goTo(0), disabled: !position },
    {
      icon: "back",
      label: t("game.replay.stepBack"),
      run: () => clock.step(-1),
      disabled: !position,
    },
    {
      icon: playing ? "pause" : "play",
      label: playing ? t("game.replay.pause") : t("game.replay.play"),
      run: clock.toggle,
      disabled: n === 0,
    },
    {
      icon: "forward",
      label: t("game.replay.stepForward"),
      run: () => clock.step(1),
      disabled: position >= n,
    },
    { icon: "end", label: t("game.replay.end"), run: () => clock.goTo(n), disabled: position >= n },
  ];

  return (
    <div className="tab-body replay flex flex-col gap-4">
      <div
        className="transport flex justify-center gap-2"
        role="group"
        aria-label={t("game.replay.controls")}
      >
        {transport.map((b) => {
          const main = b.icon === "play" || b.icon === "pause";
          return (
            <Button
              key={b.icon}
              color={main ? "primary" : "secondary"}
              size={main ? "md" : "sm"}
              className={main ? "px-5" : undefined}
              iconLeading={ICONS[b.icon]}
              aria-label={b.label}
              isDisabled={b.disabled}
              onPress={b.run}
            />
          );
        })}
      </div>

      <div className="scrubber">
        <input
          type="range"
          min={0}
          max={n}
          step={1}
          value={position}
          aria-label={t("game.replay.scrubber")}
          aria-valuetext={t("game.replay.position", { position, total: n })}
          onChange={(e) => clock.goTo(Number(e.target.value))}
        />
        <div className="ticks">
          {game.moves.map((m, i) => (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              className={`tick ${m.tile ? "" : "pass"} ${i < position ? "done" : ""}`}
              style={{ ["--pair" as string]: PAIR_COLORS[pairOf(m.seat)] }}
              title={t("game.replay.tick", { n: i + 1, move: describe(i) })}
              aria-label={t("game.replay.tick", { n: i + 1, move: describe(i) })}
              onClick={() => clock.goTo(i + 1)}
            >
              {m.thinking && m.thinking !== "N" && (
                <span className="dot" style={{ background: THINKING_COLORS[m.thinking] }} />
              )}
            </button>
          ))}
        </div>
        <p className="text-xs text-tertiary">{t("game.replay.position", { position, total: n })}</p>
      </div>

      <Now
        seg={seg}
        clock={clock}
        game={game}
        name={name}
        describe={describe}
        seconds={(s) => t("game.replay.secondsLeft", { seconds: fmt.number(s) })}
      />

      {position === n && final?.result && (
        <ResultSummary result={final.result} players={game.players} />
      )}

      <div className="flex flex-wrap gap-2">
        {reveal !== null && (
          <Button
            color="secondary"
            size="sm"
            iconLeading={reveal ? EyeOff : Eye}
            aria-pressed={reveal}
            onPress={onReveal}
          >
            {reveal ? t("game.display.hide") : t("game.display.reveal")}
          </Button>
        )}
        <Button color="secondary" size="sm" iconLeading={copied ? Check : Link} onPress={copyLink}>
          {copied ? t("game.replay.linkCopied") : t("game.replay.copyLink")}
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold text-primary">{t("game.replay.speed")}</h4>
        <div className="seg" role="radiogroup" aria-label={t("game.replay.speed")}>
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              role="radio"
              aria-checked={settings.speed === speed}
              className={settings.speed === speed ? "on" : ""}
              onClick={() => set({ speed })}
            >
              {t("game.replay.speedValue", { speed: fmt.number(speed) })}
            </button>
          ))}
        </div>
        <Checkbox
          label={t("game.replay.uniform")}
          isSelected={settings.uniform}
          onChange={(uniform) => set({ uniform })}
        />
      </div>

      <details className="timing group rounded-lg ring-1 ring-secondary ring-inset">
        <summary className="flex cursor-pointer items-center justify-between px-3 py-2 text-sm font-semibold text-secondary">
          {t("game.replay.timing")}
          <ChevronDown className="size-4 text-fg-quaternary transition group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-3 px-3 pb-3">
          <p className="text-xs text-tertiary">{t("game.replay.durationsHelp")}</p>
          <div className="durations grid grid-cols-2 gap-x-3 gap-y-2">
            {THINKING_LEVELS.map((lvl) => (
              <label key={lvl} className="flex flex-col gap-1 text-xs text-secondary">
                <span>
                  <b>{lvl}</b> {t(`thinking.${lvl}`)}
                </span>
                <input
                  className="field"
                  type="number"
                  min={0}
                  max={MAX_DURATION}
                  step={0.5}
                  value={settings.durations[lvl]}
                  disabled={settings.uniform && lvl !== "N"}
                  onChange={(e) => setDuration(lvl, Number(e.target.value))}
                />
              </label>
            ))}
            <label className="flex flex-col gap-1 text-xs text-secondary">
              <span>{t("game.replay.moveTime")}</span>
              <input
                className="field"
                type="number"
                min={MOVE_TIME_RANGE[0]}
                max={MOVE_TIME_RANGE[1]}
                step={0.1}
                value={settings.move_time}
                onChange={(e) => set({ move_time: Number(e.target.value) })}
              />
            </label>
          </div>
          <Button
            color="link-color"
            size="sm"
            className="self-start"
            onPress={() => onSettings({ ...DEFAULT_REPLAY, speed: settings.speed })}
          >
            {t("game.replay.resetTiming")}
          </Button>
        </div>
      </details>

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold text-primary">{t("game.video.section")}</h4>
        {onRecord && (
          <>
            <Button
              color="secondary"
              size="sm"
              className="self-start"
              iconLeading={Clapperboard}
              isDisabled={!support?.ok || n === 0 || studioOpen}
              onPress={() => {
                clock.pause();
                setVideoOpen(true);
              }}
            >
              {t("game.video.export")}
            </Button>
            <Button
              color="secondary"
              size="sm"
              className="self-start"
              iconLeading={VideoIcon}
              isDisabled={!commentary?.ok || n === 0 || studioOpen}
              onPress={() => {
                clock.pause();
                onRecord();
              }}
            >
              {t("game.video.record")}
            </Button>
            {support === null || commentary === null ? (
              <p className="text-xs text-tertiary">{t("game.video.checking")}</p>
            ) : !support.ok ? (
              <p className="text-xs text-tertiary">
                {t(`game.video.unsupported.${support.reason}`)}
              </p>
            ) : (
              !commentary.ok && (
                <p className="text-xs text-tertiary">
                  {t(`game.video.unsupported.${commentary.reason}`)}
                </p>
              )
            )}
          </>
        )}
        <SavedVideos
          gameId={game.id}
          version={savedVersion + videosVersion}
          canSave={game.access !== "view"}
        />
      </div>

      <p className="text-xs text-tertiary">{t("game.replay.keys")}</p>

      {canMake && (
        <VideoExportDialog
          isOpen={videoOpen}
          onClose={() => setVideoOpen(false)}
          game={game}
          layout={layout}
          visibility={savedVisibility}
          replay={settings}
          onSaved={() => setSavedVersion((v) => v + 1)}
        />
      )}
    </div>
  );
}

/** What is happening now: who is thinking (with a countdown), or the move being made. */
function Now({
  seg,
  clock,
  game,
  name,
  describe,
  seconds,
}: {
  seg: Segment | null;
  clock: ReplayClock;
  game: Game;
  name: (seat: number) => string;
  describe: (i: number) => string;
  seconds: (s: number) => string;
}) {
  const { t } = useTranslation();
  if (!seg) return null;
  const seat = game.moves[seg.move].seat;
  if (seg.phase === "move")
    return (
      <p className="now text-sm text-secondary">
        <span className="pair-dot" style={{ background: PAIR_COLORS[pairOf(seat)] }} />{" "}
        {describe(seg.move)}
      </p>
    );
  return (
    <div className="now flex flex-col gap-2 text-sm text-secondary">
      <p>
        <span className="pair-dot" style={{ background: PAIR_COLORS[pairOf(seat)] }} />{" "}
        {t("game.replay.thinking", { name: name(seat) })}{" "}
        <span
          className={`tlevel ${seg.level !== "N" ? "on" : ""}`}
          style={seg.level !== "N" ? { background: THINKING_COLORS[seg.level] } : undefined}
        >
          {seg.level}
        </span>{" "}
        <span className="text-tertiary">{t(`thinking.${seg.level}`)}</span>
      </p>
      <Countdown seg={seg} clock={clock} seconds={seconds} />
    </div>
  );
}

/**
 * Seconds left and a bar that empties over the pause. The bar is a CSS animation of the
 * segment's length, so it runs without React; the number is read from the clock a few
 * times a second.
 */
function Countdown({
  seg,
  clock,
  seconds,
}: {
  seg: Segment;
  clock: ReplayClock;
  seconds: (s: number) => string;
}) {
  const { playing, version, frame } = clock;
  const len = seg.end - seg.start;
  const left = () => Math.max(0, Math.ceil(seg.end - clock.now() - 1e-6));
  const [shown, setShown] = useState(left);
  useEffect(() => {
    setShown(left());
    if (!playing) return;
    const id = setInterval(() => setShown(left()), 200);
    return () => clearInterval(id);
    // `left` reads the clock: re-run when the segment, a jump or play/pause changes it
  }, [seg, playing, version]);
  if (len <= 0) return null;
  return (
    <div className="countdown flex items-center gap-2">
      <div className="bar">
        <div
          key={`${version}-${frame.index}`}
          className="fill"
          style={{
            animationDuration: `${len}s`,
            animationDelay: `${-frame.progress * len}s`,
            animationPlayState: playing ? "running" : "paused",
          }}
        />
      </div>
      <span className="text-xs text-tertiary tabular-nums">{seconds(shown)}</span>
    </div>
  );
}
