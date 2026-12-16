/**
 * A domino tile drawn in SVG. Local coordinates are centred on the tile, long axis along x:
 * the tile spans [-unit, unit] horizontally and [-unit/2, unit/2] vertically.
 */
import { memo } from "react";

const PIP_LAYOUT: Record<number, [number, number][]> = {
  0: [],
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 1],
    [0, 1],
    [1, 1],
  ],
};

export interface TileProps {
  left: number;
  right: number;
  unit: number;
  cx?: number;
  cy?: number;
  angle?: number;
  /** move number badge, centred on a corner; kept upright regardless of the tile rotation */
  badge?: string;
  badgeColor?: string;
  /** who played the tile (a short tag), on the opposite corner; kept upright */
  tag?: string;
  /** visual emphasis for the current selection / last move */
  highlight?: "selected" | "last" | "playable" | "dim";
  onClick?: () => void;
  title?: string;
}

/** Shared gradients and filters; render once per <svg>. */
export function TileDefs({ unit }: { unit: number }) {
  return (
    <defs>
      <linearGradient id="tile-face" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fdfaf2" />
        <stop offset="0.55" stopColor="#f5efdf" />
        <stop offset="1" stopColor="#e9dfc8" />
      </linearGradient>
      <linearGradient id="tile-back" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#3a4a5e" />
        <stop offset="0.55" stopColor="#2a3747" />
        <stop offset="1" stopColor="#1c2633" />
      </linearGradient>
      <linearGradient id="tile-edge" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#c9bda3" />
        <stop offset="1" stopColor="#8d8168" />
      </linearGradient>
      <radialGradient id="pip" cx="0.38" cy="0.35" r="0.7">
        <stop offset="0" stopColor="#4a423c" />
        <stop offset="0.6" stopColor="#1a1715" />
        <stop offset="1" stopColor="#050404" />
      </radialGradient>
      <filter id="tile-shadow" x="-20%" y="-40%" width="140%" height="180%">
        <feDropShadow
          dx={unit * 0.03}
          dy={unit * 0.06}
          stdDeviation={unit * 0.06}
          floodColor="#000"
          floodOpacity="0.45"
        />
      </filter>
      <filter id="glow" x="-30%" y="-60%" width="160%" height="220%">
        <feGaussianBlur stdDeviation={unit * 0.18} result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  );
}

function Pips({ value, cx, unit }: { value: number; cx: number; unit: number }) {
  const spread = unit * 0.26;
  const r = unit * 0.085;
  return (
    <g>
      {PIP_LAYOUT[value]?.map(([px, py], i) => (
        <g key={i}>
          <circle cx={cx + px * spread} cy={py * spread} r={r} fill="url(#pip)" />
          <circle
            cx={cx + px * spread - r * 0.3}
            cy={py * spread - r * 0.35}
            r={r * 0.28}
            fill="#fff"
            opacity="0.35"
          />
        </g>
      ))}
    </g>
  );
}

export interface MarkStyle {
  text: string;
  fill: string;
  color?: string;
}

/**
 * Round label such as the thinking level, drawn upright. The dark outer ring keeps light fills
 * readable on any felt; the white inner ring separates it from the fill. `r` is in units.
 */
export function Mark({
  text,
  fill,
  color = "#1b1b1b",
  unit,
  r,
  cx = 0,
  cy = 0,
}: MarkStyle & { unit: number; r: number; cx?: number; cy?: number }) {
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <circle r={unit * r} fill={fill} stroke="#1b1b1b" strokeWidth={unit * r * 0.12} />
      <circle
        r={unit * r * 0.86}
        fill="none"
        stroke="#fff"
        strokeOpacity={0.85}
        strokeWidth={unit * r * 0.09}
      />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={unit * r * 1.15}
        fontFamily="ui-sans-serif, system-ui, Helvetica, Arial"
        fontWeight={800}
        fill={color}
      >
        {text}
      </text>
    </g>
  );
}

export const DominoTile = memo(function DominoTile({
  left,
  right,
  unit,
  cx = 0,
  cy = 0,
  angle = 0,
  badge,
  badgeColor = "#2b4c7e",
  tag,
  highlight,
  onClick,
  title,
}: TileProps) {
  const w = unit * 2;
  const h = unit;
  const rx = unit * 0.12;
  const stroke =
    highlight === "selected"
      ? "#f3b53f"
      : highlight === "last"
        ? "#e4572e"
        : highlight === "playable"
          ? "#6fc3a0"
          : "url(#tile-edge)";
  const strokeWidth = highlight && highlight !== "dim" ? unit * 0.07 : unit * 0.035;
  return (
    <g
      transform={`translate(${cx} ${cy}) rotate(${angle})`}
      onClick={onClick}
      style={onClick ? { cursor: "pointer" } : undefined}
      opacity={highlight === "dim" ? 0.45 : 1}
    >
      {title && <title>{title}</title>}
      <g filter="url(#tile-shadow)">
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={rx} fill="url(#tile-face)" />
      </g>
      {/* bevel */}
      <rect
        x={-w / 2 + unit * 0.05}
        y={-h / 2 + unit * 0.05}
        width={w - unit * 0.1}
        height={h - unit * 0.1}
        rx={rx * 0.7}
        fill="none"
        stroke="#fff"
        strokeOpacity="0.55"
        strokeWidth={unit * 0.03}
      />
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={rx}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        filter={highlight === "selected" ? "url(#glow)" : undefined}
      />
      {/* divider */}
      <line
        x1={0}
        y1={-h / 2 + unit * 0.12}
        x2={0}
        y2={h / 2 - unit * 0.12}
        stroke="#8d8168"
        strokeWidth={unit * 0.035}
        strokeLinecap="round"
      />
      <circle
        cx={0}
        cy={0}
        r={unit * 0.04}
        fill="#b89a52"
        stroke="#6b5a2c"
        strokeWidth={unit * 0.012}
      />
      <Pips value={left} cx={-unit / 2} unit={unit} />
      <Pips value={right} cx={unit / 2} unit={unit} />
      {badge && (
        <g transform={`translate(${-w / 2} ${-h / 2}) rotate(${-angle})`} pointerEvents="none">
          <circle r={unit * 0.17} fill={badgeColor} stroke="#fff" strokeWidth={unit * 0.025} />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={unit * 0.2}
            fontFamily="ui-sans-serif, system-ui, Helvetica, Arial"
            fontWeight={700}
            fill="#fff"
          >
            {badge}
          </text>
        </g>
      )}
      {tag && (
        <g
          transform={`translate(${w / 2} ${h / 2}) rotate(${-angle})`}
          pointerEvents="none"
          data-tile-tag=""
        >
          <rect
            x={-unit * (0.11 + 0.08 * [...tag].length)}
            y={-unit * 0.15}
            width={unit * (0.22 + 0.16 * [...tag].length)}
            height={unit * 0.3}
            rx={unit * 0.15}
            fill="#fdfaf2"
            stroke={badgeColor}
            strokeWidth={unit * 0.04}
          />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={unit * 0.19}
            fontFamily="ui-sans-serif, system-ui, Helvetica, Arial"
            fontWeight={800}
            fill={badgeColor}
          >
            {tag}
          </text>
        </g>
      )}
    </g>
  );
});

/** The "u" of the Capicúa logo (brand/capicua-icon.svg), centred near (0, -31.5). */
const LOGO_U =
  "M-5.28 -11.34C1.16 -11.34 5.1 -14.92 7.25 -20.5L7.42 -11.84H19.16V-51.84H6.67V-29.01C6.67 -24.36 3.92 -21.61 -0.16 -21.61C-4.24 -21.61 -6.67 -24.29 -6.67 -28.8V-51.84H-19.16V-26.36C-19.16 -17.31 -13.69 -11.34 -5.28 -11.34Z";

/**
 * The Capicúa mark on the back of a tile: the "u" with its accent, a little red domino.
 * Drawn along the long axis, facing the player who holds the tile.
 */
function BackLogo({ unit }: { unit: number }) {
  // the mark spans about 38 × 68 logo units (the accent included), centred on (0, -45)
  const k = (unit * 1.15) / 68;
  return (
    <g transform={`rotate(90) scale(${k}) translate(0 45)`} pointerEvents="none">
      <path d={LOGO_U} fill="#e9dcb8" fillOpacity={0.9} />
      <g transform="translate(6 -69.3) rotate(28)">
        <rect
          x={-5.5}
          y={-10}
          width={11}
          height={20}
          rx={3}
          fill="#d23a3a"
          stroke="#0e141b"
          strokeWidth={2}
        />
        <line
          x1={-2.5}
          y1={0}
          x2={2.5}
          y2={0}
          stroke="#fff8ec"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

export interface TileBackProps {
  unit: number;
  cx?: number;
  cy?: number;
  angle?: number;
}

/**
 * A face-down tile. It carries nothing about the tile it hides (no pips, no title), so a
 * hidden hand cannot be read from the page or from an exported SVG.
 */
export const TileBack = memo(function TileBack({ unit, cx = 0, cy = 0, angle = 0 }: TileBackProps) {
  const w = unit * 2;
  const h = unit;
  const rx = unit * 0.12;
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${angle})`} data-tile-back="">
      <g filter="url(#tile-shadow)">
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={rx} fill="url(#tile-back)" />
      </g>
      <rect
        x={-w / 2 + unit * 0.05}
        y={-h / 2 + unit * 0.05}
        width={w - unit * 0.1}
        height={h - unit * 0.1}
        rx={rx * 0.7}
        fill="none"
        stroke="#fff"
        strokeOpacity="0.2"
        strokeWidth={unit * 0.03}
      />
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={rx}
        fill="none"
        stroke="#0e141b"
        strokeWidth={unit * 0.035}
      />
      <BackLogo unit={unit} />
    </g>
  );
});
