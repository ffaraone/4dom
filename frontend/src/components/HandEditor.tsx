import { Eraser, Shuffle, WandSparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Trans, useTranslation } from "react-i18next";
import type { Tile } from "../api/types";
import { ALL_TILES, SEAT_KEYS, pairOf, sameTile, tileKey } from "../api/types";
import { UiError, errorMessage } from "../i18n/errors";
import { PAIR_COLORS } from "./Table";
import { DominoTile, TileDefs } from "./Tile";

interface Props {
  hands: Tile[][];
  players: string[];
  firstSeat: number;
  onChange: (next: { hands?: Tile[][]; players?: string[]; firstSeat?: number }) => void;
  disabled?: boolean;
}

/** Parse "6-4 5|3 21"; throws a UiError (`errors.hand.*`) naming the bad token. */
export function parseHandText(text: string): Tile[] {
  const tiles: Tile[] = [];
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const m = token.match(/^(\d)[-|/:]?(\d)$/);
    if (!m) throw new UiError("hand.unreadable", { token });
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 6 || b > 6) throw new UiError("hand.invalidTile", { token });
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

/**
 * The seat whose hand can be completed: the other three hold seven tiles each and this one
 * fewer, so the tiles nobody holds are exactly what it is missing. Null otherwise.
 */
export function seatToComplete(hands: Tile[][]): number | null {
  const short = [0, 1, 2, 3].filter((s) => hands[s].length !== 7);
  return short.length === 1 && hands[short[0]].length < 7 ? short[0] : null;
}

/** The hands with the tiles nobody holds given to `seat`. */
export function completeHand(hands: Tile[][], seat: number): Tile[][] {
  const rest = ALL_TILES.filter((tile) => !hands.some((h) => h.some((x) => sameTile(x, tile))));
  return hands.map((h, s) =>
    s === seat ? [...h, ...rest].sort((a, b) => b[0] - a[0] || b[1] - a[1]) : h,
  );
}

const SEAT_TINT = ["#2b4c7e", "#9b2e2e", "#3a6fb5", "#c24b4b"];

export function HandEditor({ hands, players, firstSeat, onChange, disabled }: Props) {
  const [activeSeat, setActiveSeat] = useState(firstSeat);
  const [texts, setTexts] = useState<Record<number, string>>({});
  const { t } = useTranslation();
  const [error, setError] = useState<unknown>(null);
  const seatName = (seat: number) => t(`seats.${SEAT_KEYS[seat]}`);

  const owner = (tile: Tile): number => hands.findIndex((h) => h.some((t) => sameTile(t, tile)));

  function assign(tile: Tile) {
    if (disabled) return;
    const next = hands.map((h) => h.filter((t) => !sameTile(t, tile)));
    const current = owner(tile);
    if (current !== activeSeat) {
      if (next[activeSeat].length >= 7) {
        setError(new UiError("hand.full", { seat: activeSeat }));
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
      if (tiles.length > 7) throw new UiError("hand.tooMany");
      const next = hands.map((h, s) =>
        s === seat ? [] : h.filter((t) => !tiles.some((x) => sameTile(x, t))),
      );
      next[seat] = tiles;
      setError(null);
      onChange({ hands: next });
      setTexts((t) => ({ ...t, [seat]: undefined as unknown as string }));
    } catch (e) {
      setError(e);
    }
  }

  const fillSeat = seatToComplete(hands);
  const unit = 22;
  return (
    <div className="hand-editor flex flex-col gap-3">
      <div className="seat-grid grid grid-cols-1 gap-2">
        {[0, 1, 2, 3].map((seat) => (
          <div
            key={seat}
            className={`seat-card flex flex-col gap-2 ${activeSeat === seat ? "active" : ""}`}
            onClick={() => setActiveSeat(seat)}
          >
            <div className="seat-head flex items-center gap-2 text-sm">
              <span className="pair-dot" style={{ background: PAIR_COLORS[pairOf(seat)] }} />
              <input
                className="seat-name field flex-1 font-semibold"
                value={players[seat] ?? ""}
                disabled={disabled}
                onChange={(e) => {
                  const next = [...players];
                  next[seat] = e.target.value;
                  onChange({ players: next });
                }}
                aria-label={t("hand.playerName", { seat: seatName(seat) })}
              />
              <span className="text-tertiary">{seatName(seat)}</span>
              <span className={`count ${hands[seat].length === 7 ? "ok" : ""}`}>
                {hands[seat].length}/7
              </span>
            </div>
            <label className="radio flex items-center gap-2 text-xs text-secondary">
              <input
                type="radio"
                name="first"
                className="accent-brand-600"
                checked={firstSeat === seat}
                disabled={disabled}
                onChange={() => onChange({ firstSeat: seat })}
              />
              {t("hand.opens")}
            </label>
            <input
              className="hand-text field"
              placeholder={t("hand.placeholder")}
              disabled={disabled}
              value={texts[seat] ?? hands[seat].map(tileKey).join(" ")}
              onChange={(e) => setTexts((t) => ({ ...t, [seat]: e.target.value }))}
              onBlur={() => applyText(seat)}
              onKeyDown={(e) => e.key === "Enter" && applyText(seat)}
            />
          </div>
        ))}
      </div>

      <p className="text-xs text-tertiary">
        <Trans
          i18nKey="hand.clickToGive"
          values={{ name: players[activeSeat] || seatName(activeSeat) }}
          components={{ b: <b /> }}
        />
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
                title={o >= 0 ? `${tileKey(tile)} · ${players[o] || seatName(o)}` : tileKey(tile)}
              />
            </g>
          );
        })}
      </svg>
      {error ? <p className="text-sm text-error-primary">{errorMessage(error)}</p> : null}
      {!disabled && (
        <div className="flex flex-wrap gap-3">
          <Button
            color="secondary"
            size="sm"
            iconLeading={Shuffle}
            onPress={() => onChange({ hands: shuffleDeal() })}
          >
            {t("hand.deal")}
          </Button>
          {fillSeat !== null && (
            <Button
              color="secondary"
              size="sm"
              iconLeading={WandSparkles}
              onPress={() => {
                setError(null);
                onChange({ hands: completeHand(hands, fillSeat) });
              }}
            >
              {t("hand.complete", { name: players[fillSeat] || seatName(fillSeat) })}
            </Button>
          )}
          <Button
            color="secondary"
            size="sm"
            iconLeading={Eraser}
            onPress={() => onChange({ hands: [[], [], [], []] })}
          >
            {t("hand.clear")}
          </Button>
        </div>
      )}
    </div>
  );
}
