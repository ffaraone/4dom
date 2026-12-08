import { type ReactNode, forwardRef, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game, GameState, LayoutSettings, Thinking, Tile } from "../api/types";
import { SEAT_KEYS, pairOf, sameTile, tileKey } from "../api/types";
import { CALLOUT, DEFAULT_TABLE, cachedLayoutLine, placeCallouts } from "../domino/layout";
import { sortHand } from "../domino/timeline";
import { ALL_VISIBLE, type Visibility } from "../domino/visibility";
import { DominoTile, Mark, type MarkStyle, TileBack, TileDefs } from "./Tile";

export const PAIR_COLORS = ["#2b4c7e", "#9b2e2e"];
/** The pair colours for text on the page: lighter in dark mode (styles.css `--pair-*`). */
export const PAIR_TEXT_COLORS = ["var(--pair-0)", "var(--pair-1)"];

/** Fill colour of the thinking mark per level; N shows no mark. */
export const THINKING_COLORS: Record<Thinking, string> = {
  N: "transparent",
  S: "#ffe08a",
  M: "#f59e3b",
  L: "#d7263d",
};
export const thinkingMark = (level: Thinking | undefined): MarkStyle | undefined =>
  level && level !== "N"
    ? { text: level, fill: THINKING_COLORS[level], color: level === "L" ? "#fff" : "#1b1b1b" }
    : undefined;

export const THEMES = {
  green: {
    felt: ["#3f8a52", "#2b6a3d", "#1f5230"],
    rim: ["#7a4b25", "#4d2d14"],
    text: "#f4efe3",
    bg: "#1c1a17",
  },
  blue: {
    felt: ["#3d6f9e", "#2b5479", "#1f3f5c"],
    rim: ["#6e5641", "#3e2e22"],
    text: "#f0f3f7",
    bg: "#171a1e",
  },
  wood: {
    felt: ["#c89a63", "#a97b48", "#8d6237"],
    rim: ["#4e3017", "#2d1a0b"],
    text: "#fff7e8",
    bg: "#1b140d",
  },
  paper: {
    felt: ["#ffffff", "#f7f4ec", "#efeadd"],
    rim: ["#b9b2a3", "#8f887a"],
    text: "#2a2621",
    bg: "#ffffff",
  },
} as const;
export type ThemeName = keyof typeof THEMES;

export interface TableProps {
  game: Game;
  state: GameState | null;
  layout: LayoutSettings;
  /** px per unit */
  unit?: number;
  interactive?: boolean;
  /** face up per seat (already resolved for the tab and *reveal*); default: all */
  visibility?: Visibility;
  selected?: Tile | null;
  onSelectTile?: (tile: Tile | null) => void;
  onPlay?: (tile: Tile, end: 0 | 1) => void;
  onToggleTurn?: (index: number) => void;
  /** what the replay draws over the table (F3) */
  replay?: ReplayOverlay;
}

export interface ReplayOverlay {
  /** the seat whose player is thinking: its label is highlighted */
  thinking?: { seat: number };
  /** a "pass" bubble over the seat's hand */
  pass?: { seat: number };
  /**
   * the placed tile `index` travels from hand slot `slot` of `count` at `seat` to its
   * place, in `duration` seconds, starting `elapsed` seconds in
   */
  flying?: {
    index: number;
    seat: number;
    slot: number;
    count: number;
    duration: number;
    elapsed: number;
    paused: boolean;
    /** changes when the same flight starts again (a jump on the replay clock) */
    id: number;
  };
}

interface Pose {
  x: number;
  y: number;
  angle: number;
  scale: number;
}

/**
 * Moves its children from `from` to where they are drawn (`to`) with a Web Animation, so the
 * flight needs no React render per frame. Skipped when the user prefers reduced motion.
 */
function Flight({
  from,
  to,
  duration,
  elapsed,
  paused,
  children,
}: {
  from: Pose;
  to: Pose;
  duration: number;
  elapsed: number;
  paused: boolean;
  children: ReactNode;
}) {
  const ref = useRef<SVGGElement>(null);
  const anim = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== "function" || duration <= 0) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const turn = ((((from.angle - to.angle) % 360) + 540) % 360) - 180;
    const back = `translate(${-to.x}px, ${-to.y}px)`;
    const a = el.animate(
      [
        {
          transform: `translate(${from.x}px, ${from.y}px) rotate(${turn}deg) scale(${from.scale / to.scale}) ${back}`,
        },
        { transform: `translate(${to.x}px, ${to.y}px) rotate(0deg) scale(1) ${back}` },
      ],
      { duration: duration * 1000, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)", fill: "backwards" },
    );
    a.currentTime = Math.min(elapsed, duration) * 1000;
    anim.current = a;
    return () => {
      a.cancel();
      anim.current = null;
    };
    // runs once: a new flight is a new element (keyed by the caller)
  }, []);
  useLayoutEffect(() => {
    if (paused) anim.current?.pause();
    else anim.current?.play();
  }, [paused]);
  return (
    <g ref={ref} style={{ transformBox: "view-box", transformOrigin: "0 0" }}>
      {children}
    </g>
  );
}

const HAND_BAND = 3.6; // units reserved on each side for a hand + label

const LEGEND_LEVELS: Thinking[] = ["S", "M", "L"];
/** Average width of a legend character in units (font size 0.28 units). */
const LEGEND_CHAR = 0.16;

/**
 * x of each legend entry (mark centre), in units from the legend start, so that labels of
 * any length in any language do not overlap.
 */
export function legendSlots(title: string, labels: string[]): number[] {
  let x = (title.length + 1) * LEGEND_CHAR + 0.45;
  return labels.map((label) => {
    const at = x;
    x += 0.3 + label.length * LEGEND_CHAR + 0.65;
    return at;
  });
}
const PAD = 0.3;

export const DominoTable = forwardRef<SVGSVGElement, TableProps>(function DominoTable(
  {
    game,
    state,
    layout,
    unit = 40,
    interactive = false,
    visibility = ALL_VISIBLE,
    selected,
    onSelectTile,
    onPlay,
    onToggleTurn,
    replay,
  },
  ref,
) {
  // `t` names tiles below; the translation function is `tx`
  const { t: tx } = useTranslation();
  const seatShort = (seat: number) => tx(`seatsShort.${SEAT_KEYS[seat]}`);
  const theme = THEMES[layout.theme ?? "green"];
  const table = layout.table ?? DEFAULT_TABLE;
  const showHands = layout.show_hands ?? true;
  const showNumbers = layout.show_numbers ?? false;
  const showLabels = layout.show_labels ?? true;
  const showThinking = layout.show_thinking ?? true;
  const band = showHands ? HAND_BAND : showLabels ? 1.2 : 0.5;

  // keyed on the placed tiles, not the state: the replay passes copies of a state that share
  // them, and the layout is the costly part of a render
  const placed = state?.placed;
  const line = useMemo(() => cachedLayoutLine(placed ?? [], layout), [placed, layout]);
  const [hoverEnd, setHoverEnd] = useState<0 | 1 | null>(null);

  const W = (table.w + 2 * (band + PAD)) * unit;
  const H = (table.h + 2 * (band + PAD)) * unit;
  const ox = W / 2;
  const oy = H / 2;
  const tw = table.w * unit;
  const th = table.h * unit;
  const rim = unit * 0.38;

  const hands = state?.hands ?? game.hands;
  const current = state?.current_seat ?? null;
  const legal = state?.legal_moves ?? [];
  const lastIndex = line.tiles.length ? line.tiles[line.tiles.length - 1].index : -1;
  const legalEndsForSelected = selected
    ? legal.filter((m) => sameTile(m.tile, selected)).map((m) => m.end)
    : [];
  const passes = state?.passes ?? [];
  const thinkingByIndex = new Map((state?.placed ?? []).map((p) => [p.index, p.thinking]));
  const anyThinking =
    showThinking && (state?.placed ?? []).some((p) => p.thinking && p.thinking !== "N");
  const callouts = useMemo(
    () =>
      showThinking
        ? placeCallouts(
            line,
            (placed ?? []).filter((p) => thinkingMark(p.thinking)).map((p) => p.index),
          )
        : [],
    [line, placed, showThinking],
  );

  function handTransform(
    seat: number,
    i: number,
    count: number,
  ): { x: number; y: number; angle: number } {
    const gap = unit * 1.18;
    const offset = (i - (count - 1) / 2) * gap;
    switch (seat) {
      case 0:
        return { x: ox + offset, y: oy + th / 2 + rim + unit * 1.55, angle: -90 };
      case 2:
        return { x: ox + offset, y: oy - th / 2 - rim - unit * 1.55, angle: 90 };
      case 1:
        return { x: ox + tw / 2 + rim + unit * 1.55, y: oy + offset, angle: 0 };
      default:
        return { x: ox - tw / 2 - rim - unit * 1.55, y: oy + offset, angle: 180 };
    }
  }

  /** width of the highlight behind a seat's label, from the length of its first line */
  function labelWidth(seat: number, status: string): number {
    const name = game.players[seat] || seatShort(seat);
    const sideSeat = seat === 1 || seat === 3;
    const chars = name.length + 4 + (!sideSeat && status ? status.length + 5 : 0);
    return chars * unit * 0.22 + unit * 0.4;
  }

  function labelPos(seat: number): { x: number; y: number; rotate: number } {
    const out = rim + (showHands ? unit * 3.0 : unit * 0.6);
    const sideOut = rim + (showHands ? unit * 1.55 : unit * 0.6);
    switch (seat) {
      case 0:
        return { x: ox, y: oy + th / 2 + out, rotate: 0 };
      case 2:
        return { x: ox, y: oy - th / 2 - out, rotate: 0 };
      case 1:
        return showHands
          ? {
              x: ox + tw / 2 + sideOut,
              y: oy - (hands[1]?.length ?? 0) * unit * 0.59 - unit * 0.6,
              rotate: 0,
            }
          : { x: ox + tw / 2 + sideOut, y: oy, rotate: 90 };
      default:
        return showHands
          ? {
              x: ox - tw / 2 - sideOut,
              y: oy - (hands[3]?.length ?? 0) * unit * 0.59 - unit * 0.6,
              rotate: 0,
            }
          : { x: ox - tw / 2 - sideOut, y: oy, rotate: -90 };
    }
  }

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      style={{
        maxWidth: "100%",
        height: "auto",
        display: "block",
        background: theme.bg,
        borderRadius: 12,
      }}
      fontFamily="ui-sans-serif, system-ui, 'Helvetica Neue', Arial"
    >
      <TileDefs unit={unit} />
      <defs>
        <radialGradient id="felt" cx="0.5" cy="0.45" r="0.75">
          <stop offset="0" stopColor={theme.felt[0]} />
          <stop offset="0.6" stopColor={theme.felt[1]} />
          <stop offset="1" stopColor={theme.felt[2]} />
        </radialGradient>
        <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={theme.rim[0]} />
          <stop offset="1" stopColor={theme.rim[1]} />
        </linearGradient>
        <filter id="felt-texture" x="0" y="0" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves="2"
            seed="7"
            result="n"
          />
          <feColorMatrix in="n" type="saturate" values="0" result="g" />
          <feComponentTransfer in="g" result="t">
            <feFuncA type="linear" slope="0.08" />
          </feComponentTransfer>
          <feBlend in="SourceGraphic" in2="t" mode="multiply" />
        </filter>
        <filter id="inner-shadow">
          <feOffset dx="0" dy="0" />
          <feGaussianBlur stdDeviation={unit * 0.35} result="blur" />
          <feComposite
            in="SourceGraphic"
            in2="blur"
            operator="arithmetic"
            k2="-1"
            k3="1"
            result="shadow"
          />
          <feFlood floodColor="#000" floodOpacity="0.5" />
          <feComposite in2="shadow" operator="in" />
          <feComposite in2="SourceGraphic" operator="over" />
        </filter>
      </defs>

      {/* rim and felt */}
      <rect
        x={ox - tw / 2 - rim}
        y={oy - th / 2 - rim}
        width={tw + 2 * rim}
        height={th + 2 * rim}
        rx={unit * 0.8}
        fill="url(#rim)"
      />
      <rect
        x={ox - tw / 2}
        y={oy - th / 2}
        width={tw}
        height={th}
        rx={unit * 0.5}
        fill="url(#felt)"
        filter={layout.theme === "paper" ? undefined : "url(#felt-texture)"}
      />
      <rect
        x={ox - tw / 2}
        y={oy - th / 2}
        width={tw}
        height={th}
        rx={unit * 0.5}
        fill="none"
        stroke="#000"
        strokeOpacity="0.25"
        strokeWidth={unit * 0.08}
      />

      {/* line of play */}
      {line.tiles.map((t) => {
        const tile = (
          <DominoTile
            key={t.index}
            unit={unit * t.scale}
            cx={ox + t.cx * unit}
            cy={oy + t.cy * unit}
            angle={t.angle}
            left={t.left}
            right={t.right}
            badge={showNumbers ? String(t.index + 1) : undefined}
            badgeColor={PAIR_COLORS[pairOf(t.seat)]}
            highlight={interactive && t.index === lastIndex ? "last" : undefined}
            onClick={
              interactive && onToggleTurn && !t.isFirst ? () => onToggleTurn(t.index) : undefined
            }
            title={`${t.index + 1}. ${seatShort(t.seat)} ${t.left}-${t.right}${
              interactive && !t.isFirst ? ` ${tx("table.bendHint")}` : ""
            }`}
          />
        );
        const fly = replay?.flying;
        if (!fly || fly.index !== t.index) return tile;
        const start = handTransform(fly.seat, fly.slot, fly.count);
        return (
          <Flight
            key={`flight-${t.index}-${fly.id}`}
            from={{ ...start, scale: 1 }}
            to={{ x: ox + t.cx * unit, y: oy + t.cy * unit, angle: t.angle, scale: t.scale }}
            duration={fly.duration}
            elapsed={fly.elapsed}
            paused={fly.paused}
          >
            {tile}
          </Flight>
        );
      })}

      {/* thinking-time callouts, outside the tiles */}
      {callouts.map((c) => {
        const mark = thinkingMark(thinkingByIndex.get(c.index));
        // a tile in flight gets its mark when it lands
        if (!mark || replay?.flying?.index === c.index) return null;
        const x = ox + c.x * unit;
        const y = oy + c.y * unit;
        const ax = ox + c.ax * unit;
        const ay = oy + c.ay * unit;
        return (
          <g key={c.index} pointerEvents="none">
            <line
              x1={ax}
              y1={ay}
              x2={x}
              y2={y}
              stroke="#1b1b1b"
              strokeWidth={unit * 0.09}
              strokeLinecap="round"
            />
            <line
              x1={ax}
              y1={ay}
              x2={x}
              y2={y}
              stroke={mark.fill}
              strokeWidth={unit * 0.04}
              strokeLinecap="round"
            />
            <Mark {...mark} unit={unit} r={CALLOUT.r} cx={x} cy={y} />
          </g>
        );
      })}

      {/* open ends */}
      {interactive &&
        selected &&
        line.ends.map((e) => {
          const ok = legalEndsForSelected.includes(e.end);
          const x = ox + (e.x + e.dir.x * 0.9 * line.scale) * unit;
          const y = oy + (e.y + e.dir.y * 0.9 * line.scale) * unit;
          return (
            <g
              key={e.end}
              transform={`translate(${x} ${y})`}
              style={{ cursor: ok ? "pointer" : "not-allowed" }}
              onClick={() => ok && onPlay?.(selected, e.end)}
              onMouseEnter={() => setHoverEnd(e.end)}
              onMouseLeave={() => setHoverEnd(null)}
              opacity={ok ? 1 : 0.35}
            >
              <circle
                r={unit * 0.5}
                fill={ok ? "#f3b53f" : "#777"}
                stroke="#fff"
                strokeWidth={unit * 0.06}
                filter={hoverEnd === e.end && ok ? "url(#glow)" : undefined}
              />
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={unit * 0.42}
                fontWeight={700}
                fill="#1b1b1b"
              >
                {e.pip}
              </text>
            </g>
          );
        })}

      {/* hands */}
      {showHands &&
        [0, 1, 2, 3].map((seat) => {
          const hand = sortHand(hands[seat] ?? []);
          const faceUp = visibility[seat] ?? true;
          const isCurrent = current === seat;
          const lp = labelPos(seat);
          const passCount = passes.filter((p) => p.seat === seat).length;
          const sideSeat = seat === 1 || seat === 3;
          const status = [
            state?.first_seat === seat ? tx("table.opens") : null,
            passCount ? tx("table.passed", { count: passCount }) : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <g key={seat}>
              {!faceUp &&
                hand.map((_, i) => {
                  // keyed by position: nothing about the hidden tile reaches the DOM
                  const { x, y, angle } = handTransform(seat, i, hand.length);
                  return <TileBack key={`back-${i}`} unit={unit} cx={x} cy={y} angle={angle} />;
                })}
              {faceUp &&
                hand.map((tile, i) => {
                  const { x, y, angle } = handTransform(seat, i, hand.length);
                  const playable = isCurrent && legal.some((m) => sameTile(m.tile, tile));
                  const isSel = !!selected && sameTile(selected, tile);
                  const lift = isSel ? unit * 0.3 : 0;
                  const dx = seat === 1 ? -lift : seat === 3 ? lift : 0;
                  const dy = seat === 0 ? -lift : seat === 2 ? lift : 0;
                  return (
                    <DominoTile
                      key={tileKey(tile)}
                      unit={unit}
                      cx={x + dx}
                      cy={y + dy}
                      angle={angle}
                      left={tile[0]}
                      right={tile[1]}
                      highlight={
                        isSel
                          ? "selected"
                          : interactive && isCurrent && !playable
                            ? "dim"
                            : undefined
                      }
                      onClick={
                        interactive && isCurrent && playable
                          ? () => onSelectTile?.(isSel ? null : tile)
                          : undefined
                      }
                      title={`${tile[0]}-${tile[1]}`}
                    />
                  );
                })}
              {showLabels && (
                <g transform={`translate(${lp.x} ${lp.y}) rotate(${lp.rotate})`}>
                  {replay?.thinking?.seat === seat && (
                    <rect
                      className="replay-thinking"
                      data-replay-thinking=""
                      x={-labelWidth(seat, status) / 2}
                      y={-unit * 0.38}
                      width={labelWidth(seat, status)}
                      height={unit * 0.76}
                      rx={unit * 0.38}
                      fill="#f3b53f"
                      fillOpacity={0.3}
                      stroke="#f3b53f"
                      strokeWidth={unit * 0.05}
                    />
                  )}
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={unit * 0.4}
                    fontWeight={isCurrent ? 700 : 500}
                    fill={theme.text}
                  >
                    {isCurrent && (
                      <tspan fill="#f3b53f" fontWeight={800}>
                        {"▶ "}
                      </tspan>
                    )}
                    <tspan
                      fill={PAIR_COLORS[pairOf(seat)]}
                      stroke={theme.text}
                      strokeWidth={unit * 0.012}
                    >
                      {"● "}
                    </tspan>
                    {game.players[seat] || seatShort(seat)}
                    {!sideSeat && status && (
                      <tspan fill={theme.text} opacity={0.65} fontWeight={400}>
                        {`  ·  ${status}`}
                      </tspan>
                    )}
                  </text>
                  {sideSeat && status && (
                    <text
                      y={unit * 0.48}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={unit * 0.3}
                      fill={theme.text}
                      opacity={0.65}
                    >
                      {status}
                    </text>
                  )}
                </g>
              )}
              {replay?.pass?.seat === seat && (
                <PassBubble
                  unit={unit}
                  {...(showHands
                    ? handTransform(seat, (hand.length - 1) / 2, hand.length)
                    : { x: (lp.x + ox) / 2, y: (lp.y + oy) / 2 })}
                  text={tx("table.pass")}
                />
              )}
            </g>
          );
        })}

      {/* legend for the thinking marks: the letters are the same in every language */}
      {anyThinking && (
        <g transform={`translate(${ox - tw / 2 + unit * 0.5} ${oy + th / 2 + rim + unit * 0.35})`}>
          <text fontSize={unit * 0.28} fill={theme.text} opacity={0.75} dominantBaseline="central">
            <tspan fontWeight={600}>{tx("table.thinkingTime")} </tspan>
          </text>
          {legendSlots(
            tx("table.thinkingTime"),
            LEGEND_LEVELS.map((lvl) => tx(`thinking.${lvl}`)),
          ).map((x, i) => (
            <g key={LEGEND_LEVELS[i]} transform={`translate(${x * unit} 0)`}>
              <Mark {...thinkingMark(LEGEND_LEVELS[i])!} unit={unit} r={0.2} />
              <text
                x={unit * 0.3}
                dominantBaseline="central"
                fontSize={unit * 0.28}
                fill={theme.text}
                opacity={0.75}
              >
                {tx(`thinking.${LEGEND_LEVELS[i]}`)}
              </text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
});

/** "pass", over the hand of the player who passed. */
function PassBubble({ unit, x, y, text }: { unit: number; x: number; y: number; text: string }) {
  const w = (text.length + 2) * unit * 0.27;
  const h = unit * 0.8;
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none" data-replay-pass="">
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={h / 2}
        fill="#1b1b1b"
        fillOpacity={0.85}
        stroke="#f3b53f"
        strokeWidth={unit * 0.05}
      />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={unit * 0.42}
        fontWeight={700}
        fill="#fff"
      >
        {text}
      </text>
    </g>
  );
}
