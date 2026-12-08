/** Which hands are face up (F2). Seat order: south, east, north, west. */

import type { LayoutSettings } from "../api/types";
import { partnerOf } from "../api/types";

export type Visibility = [boolean, boolean, boolean, boolean];

export const ALL_VISIBLE: Visibility = [true, true, true, true];

/** The saved setting, or all visible when it is missing or malformed. */
export function visibleHands(layout: LayoutSettings): Visibility {
  const v = layout.visible_hands;
  if (Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "boolean"))
    return [v[0], v[1], v[2], v[3]];
  return [...ALL_VISIBLE];
}

export type Preset = "all" | "none" | "seat" | "pair";

/** `seat`: only that seat; `pair`: that seat and its partner. */
export function preset(kind: Preset, seat = 0): Visibility {
  switch (kind) {
    case "all":
      return [true, true, true, true];
    case "none":
      return [false, false, false, false];
    case "seat":
      return [0, 1, 2, 3].map((s) => s === seat) as Visibility;
    case "pair":
      return [0, 1, 2, 3].map((s) => s === seat || s === partnerOf(seat)) as Visibility;
  }
}

/**
 * The preset a setting corresponds to, or null for a custom mix. A pair is reported by its
 * lower seat (0 = south and north, 1 = east and west).
 */
export function matchPreset(v: Visibility): { kind: Preset; seat?: number } | null {
  const count = v.filter(Boolean).length;
  if (count === 4) return { kind: "all" };
  if (count === 0) return { kind: "none" };
  if (count === 1) return { kind: "seat", seat: v.indexOf(true) };
  if (count === 2) {
    const seat = v.indexOf(true);
    if (v[partnerOf(seat)]) return { kind: "pair", seat };
  }
  return null;
}

export type GameTab = "setup" | "play" | "display" | "replay";

/**
 * What the table draws. Setup and Play record the hand, so they always show every hand;
 * the Display tab (and so the exports) and the Replay tab follow the saved setting unless
 * *reveal* is on.
 */
export function effectiveVisibility(
  v: Visibility,
  opts: { tab: GameTab; reveal: boolean },
): Visibility {
  if ((opts.tab !== "display" && opts.tab !== "replay") || opts.reveal) return [...ALL_VISIBLE];
  return [...v];
}
