import { useState } from "react";
import type { Tile } from "../api/types";
import { ALL_TILES, SEAT_NAMES, pairOf, sameTile, tileKey } from "../api/types";
import { PAIR_COLORS } from "./Table";
import { DominoTile, TileDefs } from "./Tile";

interface Props {
  hands: Tile[][];
  players: string[];
  firstSeat: number;
  onChange: (next: { hands?: Tile[][]; players?: string[]; firstSeat?: number }) => void;
  disabled?: boolean;
}

export function parseHandText(text: string): Tile[] {
  const tiles: Tile[] = [];
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const m = token.match(/^(\d)[-|/:]?(\d)$/);
    if (!m) throw new Error(`cannot read tile "${token}"`);
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 6 || b > 6) throw new Error(`invalid tile "${token}"`);
    const t: Tile = a >= b ? [a, b] : [b, a];
    if (!tiles.some((x) => sameTile(x, t))) tiles.push(t);
  }
  return tiles;
}

export function shuffleDeal(): Tile[][] {
  const deck = [...ALL_TILES];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return [0, 1, 2, 3].map((s) => deck.slice(s * 7, s * 7 + 7));
}

const SEAT_TINT = ["#2b4c7e", "#9b2e2e", "#3a6fb5", "#c24b4b"];

export function HandEditor({ hands, players, firstSeat, onChange, disabled }: Props) {
  const [activeSeat, setActiveSeat] = useState(firstSeat);
  const [texts, setTexts] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);

  const owner = (tile: Tile): number => hands.findIndex((h) => h.some((t) => sameTile(t, tile)));

  function assign(tile: Tile) {
    if (disabled) return;
    const next = hands.map((h) => h.filter((t) => !sameTile(t, tile)));
    const current = owner(tile);
    if (current !== activeSeat) {
      if (next[activeSeat].length >= 7) {
        setError(`${SEAT_NAMES[activeSeat]} already holds 7 tiles`);
        return;
      }
      next[activeSeat] = [...next[activeSeat], tile].sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    }
    setError(null);
    onChange({ hands: next });
  }

  function applyText(seat: number) {
    const text = texts[seat];
    if (text === undefined) return;
    try {
      const tiles = parseHandText(text);
      if (tiles.length > 7) throw new Error("a hand holds at most 7 tiles");
      const next = hands.map((h, s) =>
        s === seat ? [] : h.filter((t) => !tiles.some((x) => sameTile(x, t))),
      );
      next[seat] = tiles;
      setError(null);
      onChange({ hands: next });
      setTexts((t) => ({ ...t, [seat]: undefined as unknown as string }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const unit = 22;
  return (
    <div className="hand-editor">
      <div className="seat-grid">
        {[0, 1, 2, 3].map((seat) => (
          <div
            key={seat}
            className={`seat-card ${activeSeat === seat ? "active" : ""}`}
            onClick={() => setActiveSeat(seat)}
          >
            <div className="seat-head">
              <span className="pair-dot" style={{ background: PAIR_COLORS[pairOf(seat)] }} />
              <input
                className="seat-name"
                value={players[seat] ?? ""}
                disabled={disabled}
                onChange={(e) => {
                  const next = [...players];
                  next[seat] = e.target.value;
                  onChange({ players: next });
                }}
                aria-label={`${SEAT_NAMES[seat]} player name`}
              />
              <span className="muted">{SEAT_NAMES[seat]}</span>
              <span className={`count ${hands[seat].length === 7 ? "ok" : ""}`}>
                {hands[seat].length}/7
              </span>
            </div>
            <label className="radio">
              <input
                type="radio"
                name="first"
                checked={firstSeat === seat}
                disabled={disabled}
                onChange={() => onChange({ firstSeat: seat })}
              />
              opens the game
            </label>
            <input
              className="hand-text"
              placeholder="e.g. 6-6 6-4 5-3 3-3 2-1 1-0 0-0"
              disabled={disabled}
              value={texts[seat] ?? hands[seat].map(tileKey).join(" ")}
              onChange={(e) => setTexts((t) => ({ ...t, [seat]: e.target.value }))}
              onBlur={() => applyText(seat)}
              onKeyDown={(e) => e.key === "Enter" && applyText(seat)}
            />
          </div>
        ))}
      </div>

      <p className="muted small">
        Click a tile to give it to <b>{players[activeSeat] || SEAT_NAMES[activeSeat]}</b>; click
        again to take it back.
      </p>
      <svg viewBox={`0 0 ${7 * unit * 2.3} ${4 * unit * 1.45}`} className="palette">
        <TileDefs unit={unit} />
        {ALL_TILES.map((tile, i) => {
          const o = owner(tile);
          const col = i % 7;
          const row = Math.floor(i / 7);
          const cx = unit * 1.15 + col * unit * 2.3;
          const cy = unit * 0.7 + row * unit * 1.45;
          return (
            <g key={tileKey(tile)}>
              {o >= 0 && (
                <rect
                  x={cx - unit - 4}
                  y={cy - unit / 2 - 4}
                  width={unit * 2 + 8}
                  height={unit + 8}
                  rx={8}
                  fill={SEAT_TINT[o]}
                  opacity={o === activeSeat ? 0.95 : 0.45}
                />
              )}
              <DominoTile
                unit={unit}
                cx={cx}
                cy={cy}
                left={tile[0]}
                right={tile[1]}
                onClick={() => assign(tile)}
                highlight={o >= 0 && o !== activeSeat ? "dim" : undefined}
                title={o >= 0 ? `${tileKey(tile)} · ${players[o] || SEAT_NAMES[o]}` : tileKey(tile)}
              />
            </g>
          );
        })}
      </svg>
      {error && <p className="error">{error}</p>}
      {!disabled && (
        <div className="row">
          <button
            type="button"
            className="secondary"
            onClick={() => onChange({ hands: shuffleDeal() })}
          >
            Deal randomly
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => onChange({ hands: [[], [], [], []] })}
          >
            Clear hands
          </button>
        </div>
      )}
    </div>
  );
}
