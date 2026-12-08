/** The Replay tab's panel (F3): transport, scrubber, what is happening, speed and timing. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game, ReplaySettings, Thinking } from "../api/types";
import { SEAT_KEYS, SPEEDS, THINKING_LEVELS, pairOf, tileKey } from "../api/types";
import {
  DEFAULT_REPLAY,
  MAX_DURATION,
  MOVE_TIME_RANGE,
  type Segment,
  replaySettings,
} from "../domino/playback";
import type { ReplayClock } from "../domino/useReplayClock";
import { useFormat } from "../i18n/format";
import { ResultSummary } from "./ResultSummary";
import { PAIR_COLORS, THINKING_COLORS } from "./Table";

interface Props {
  game: Game;
  clock: ReplayClock;
  settings: ReplaySettings;
  onSettings: (next: ReplaySettings) => void;
  /** null when every hand is face up already (nothing to reveal) */
  reveal: boolean | null;
  onReveal: () => void;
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

type IconName = "start" | "back" | "play" | "pause" | "forward" | "end";
const ICONS: Record<IconName, string> = {
  start: "M5 4h2v12H5zM16 4v12L8 10z",
  back: "M14 4v12L6 10z",
  play: "M6 4v12l10-6z",
  pause: "M5 4h4v12H5zM11 4h4v12h-4z",
  forward: "M6 4v12l8-6z",
  end: "M13 4h2v12h-2zM4 4v12l8-6z",
};
const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <path d={ICONS[name]} fill="currentColor" />
  </svg>
);

export function ReplayPanel({ game, clock, settings, onSettings, reveal, onReveal }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { frame, playing } = clock;
  const n = game.moves.length;
  const position = frame.position;
  const seg = frame.segment;
  const final = game.state;
  const [copied, setCopied] = useState(false);

  const name = (seat: number) => game.players[seat] || t(`seatsShort.${SEAT_KEYS[seat]}`);
  const towards = (end: number) =>
    game.players[end === 0 ? (game.first_seat + 2) % 4 : game.first_seat];
  const describe = (i: number) => {
    const m = game.moves[i];
    if (!m.tile) return t("game.replay.passes", { name: name(m.seat) });
    if (i === 0) return t("game.replay.opens", { name: name(m.seat), tile: tileKey(m.tile) });
    return t("game.replay.plays", {
      name: name(m.seat),
      tile: tileKey(m.tile),
      towards: towards(m.end ?? 0),
    });
  };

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
    <div className="tab-body replay">
      <div className="transport" role="group" aria-label={t("game.replay.controls")}>
        {transport.map((b) => (
          <button
            key={b.icon}
            type="button"
            className={b.icon === "play" || b.icon === "pause" ? "" : "secondary"}
            aria-label={b.label}
            title={b.label}
            disabled={b.disabled}
            onClick={b.run}
          >
            <Icon name={b.icon} />
          </button>
        ))}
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
        <p className="muted small">{t("game.replay.position", { position, total: n })}</p>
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

      <div className="row wrap">
        {reveal !== null && (
          <button className="secondary" aria-pressed={reveal} onClick={onReveal}>
            {reveal ? t("game.display.hide") : t("game.display.reveal")}
          </button>
        )}
        <button className="secondary" onClick={copyLink}>
          {copied ? t("game.replay.linkCopied") : t("game.replay.copyLink")}
        </button>
      </div>

      <h4>{t("game.replay.speed")}</h4>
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
      <label className="check">
        <input
          type="checkbox"
          checked={settings.uniform}
          onChange={(e) => set({ uniform: e.target.checked })}
        />
        {t("game.replay.uniform")}
      </label>

      <details className="timing">
        <summary>{t("game.replay.timing")}</summary>
        <p className="muted small">{t("game.replay.durationsHelp")}</p>
        <div className="durations">
          {THINKING_LEVELS.map((lvl) => (
            <label key={lvl}>
              <span>
                <b>{lvl}</b> {t(`thinking.${lvl}`)}
              </span>
              <input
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
          <label>
            <span>{t("game.replay.moveTime")}</span>
            <input
              type="number"
              min={MOVE_TIME_RANGE[0]}
              max={MOVE_TIME_RANGE[1]}
              step={0.1}
              value={settings.move_time}
              onChange={(e) => set({ move_time: Number(e.target.value) })}
            />
          </label>
        </div>
        <button
          className="link"
          onClick={() => onSettings({ ...DEFAULT_REPLAY, speed: settings.speed })}
        >
          {t("game.replay.resetTiming")}
        </button>
      </details>

      <p className="muted small">{t("game.replay.keys")}</p>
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
      <p className="now">
        <span className="pair-dot" style={{ background: PAIR_COLORS[pairOf(seat)] }} />{" "}
        {describe(seg.move)}
      </p>
    );
  return (
    <div className="now">
      <p>
        <span className="pair-dot" style={{ background: PAIR_COLORS[pairOf(seat)] }} />{" "}
        {t("game.replay.thinking", { name: name(seat) })}{" "}
        <span
          className={`tlevel ${seg.level !== "N" ? "on" : ""}`}
          style={seg.level !== "N" ? { background: THINKING_COLORS[seg.level] } : undefined}
        >
          {seg.level}
        </span>{" "}
        <span className="muted">{t(`thinking.${seg.level}`)}</span>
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
    <div className="countdown">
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
      <span className="muted small">{seconds(shown)}</span>
    </div>
  );
}
