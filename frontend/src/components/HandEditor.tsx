import { Eraser, GripVertical, Shuffle, WandSparkles } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useDrag, useDrop } from "react-aria";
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

/**
 * The setup with the players of seats `a` and `b` swapped, each with their tiles; the
 * opener follows the player.
 */
export function swapSeats(
  setup: { hands: Tile[][]; players: string[]; firstSeat: number },
  a: number,
  b: number,
): { hands: Tile[][]; players: string[]; firstSeat: number } {
  const swap = <T,>(list: T[]) => list.map((x, i) => (i === a ? list[b] : i === b ? list[a] : x));
  const { firstSeat } = setup;
  return {
    hands: swap(setup.hands),
    players: swap(setup.players),
    firstSeat: firstSeat === a ? b : firstSeat === b ? a : firstSeat,
  };
}

/** drag data of a seat card: its seat number */
const SEAT_DRAG_TYPE = "application/x-4dom-seat";

/** A seat's card, which can be dragged by its handle onto another seat's card. */
function SeatCard({
  seat,
  name,
  active,
  disabled,
  onActivate,
  onSwap,
  children,
}: {
  seat: number;
  name: string;
  active: boolean;
  disabled?: boolean;
  onActivate: () => void;
  /** a player dragged from seat `from` was dropped here */
  onSwap: (from: number) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const { dragProps, isDragging } = useDrag({
    getItems: () => [{ [SEAT_DRAG_TYPE]: String(seat), "text/plain": name }],
    getAllowedDropOperations: () => ["move"],
    isDisabled: disabled,
  });
  const { dropProps, isDropTarget } = useDrop({
    ref,
    isDisabled: disabled,
    getDropOperation: (types) => (types.has(SEAT_DRAG_TYPE) ? "move" : "cancel"),
    onDrop: async (e) => {
      for (const item of e.items) {
        if (item.kind !== "text" || !item.types.has(SEAT_DRAG_TYPE)) continue;
        const from = Number(await item.getText(SEAT_DRAG_TYPE));
        if (from !== seat && from >= 0 && from < 4) onSwap(from);
      }
    },
  });
  return (
    <div
      ref={ref}
      {...dropProps}
      className={`seat-card flex gap-1.5 ${active ? "active" : ""} ${
        isDropTarget ? "drop-target" : ""
      } ${isDragging ? "dragging" : ""}`}
      onClick={onActivate}
    >
      {!disabled && (
        <div
          {...dragProps}
          role="button"
          tabIndex={0}
          className="seat-handle"
          aria-label={t("hand.dragHandle", { name })}
          title={t("hand.dragHandle", { name })}
        >
          <GripVertical className="size-4" aria-hidden />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
    </div>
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
          <SeatCard
            key={seat}
            seat={seat}
            name={players[seat] || seatName(seat)}
            active={activeSeat === seat}
            disabled={disabled}
            onActivate={() => setActiveSeat(seat)}
            onSwap={(from) => {
              setTexts({});
              setError(null);
              if (activeSeat === from) setActiveSeat(seat);
              else if (activeSeat === seat) setActiveSeat(from);
              onChange(swapSeats({ hands, players, firstSeat }, from, seat));
            }}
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
          </SeatCard>
        ))}
      </div>
      {!disabled && <p className="text-xs text-tertiary">{t("hand.dragHint")}</p>}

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
