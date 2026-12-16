/**
 * Where things are on the table picture, in SVG pixels: the frame, the hands and the player
 * labels. `DominoTable` draws from it, and the video (F4) uses it to fly a tile from a hand to
 * the line without the DOM.
 */
import type { LayoutSettings, Tile } from "../api/types";
import { DEFAULT_TABLE } from "./layout";

/** units reserved on each side for a hand + label */
export const HAND_BAND = 3.6;
const PAD = 0.3;
/** a player's name is cut to this many characters on the table */
export const MAX_LABEL_CHARS = 24;
/** average width of a label character, in units (font size 0.4 units, a little generous) */
const LABEL_CHAR = 0.23;
/** units kept free between the rim and a side seat's label */
const LABEL_GAP = 0.15;
/** distance from the rim to the centre of a hand, in units */
const HAND_OUT = 1.55;

/**
 * room kept for the status line under a side seat's name ("opens · passed ×2", font size 0.3
 * units): about 18 characters
 */
const STATUS_UNITS = 3.1;

/** A name as the table shows it: cut short with an ellipsis when too long. */
export function labelName(name: string): string {
  const chars = [...name.trim()];
  return chars.length > MAX_LABEL_CHARS
    ? chars.slice(0, MAX_LABEL_CHARS - 1).join("") + "…"
    : chars.join("");
}

/** Estimated width of a seat's label (marks and name) in units. */
export function labelUnits(name: string): number {
  return ([...labelName(name)].length + 4) * LABEL_CHAR + 0.4;
}

export interface Pose {
  x: number;
  y: number;
  angle: number;
}

export interface TableGeometry {
  unit: number;
  /** the whole picture */
  W: number;
  H: number;
  /** centre of the felt */
  ox: number;
  oy: number;
  /** felt size and rim width */
  tw: number;
  th: number;
  rim: number;
  /** centre and angle of tile `i` of `count` in a seat's hand */
  handTransform: (seat: number, i: number, count: number) => Pose;
  /** centre of a seat's label (rotate: degrees, for labels along a side) */
  labelPos: (seat: number) => { x: number; y: number; rotate: number };
}

/**
 * `names` are the players' names as drawn: a long name on a side seat is moved outwards (and
 * the picture widened) so that its label never covers the table.
 */
export function tableGeometry(
  layout: LayoutSettings,
  hands: Tile[][],
  unit: number,
  names: string[] = [],
): TableGeometry {
  const table = layout.table ?? DEFAULT_TABLE;
  const showLabels = layout.show_labels ?? true;
  const rimUnits = 0.38;
  // a side label sits over its hand; when it is wider, its inner edge stays off the rim
  const sideWidth = (seat: number) => Math.max(labelUnits(names[seat] ?? ""), STATUS_UNITS);
  const sideCentre = (seat: number) =>
    Math.max(rimUnits + HAND_OUT, rimUnits + LABEL_GAP + sideWidth(seat) / 2);
  const sideBand = showLabels
    ? Math.max(HAND_BAND, ...[1, 3].map((seat) => sideCentre(seat) + sideWidth(seat) / 2))
    : HAND_BAND;

  const W = (table.w + 2 * (sideBand + PAD)) * unit;
  const H = (table.h + 2 * (HAND_BAND + PAD)) * unit;
  const ox = W / 2;
  const oy = H / 2;
  const tw = table.w * unit;
  const th = table.h * unit;
  const rim = unit * rimUnits;

  function handTransform(seat: number, i: number, count: number): Pose {
    const gap = unit * 1.18;
    const offset = (i - (count - 1) / 2) * gap;
    const out = unit * HAND_OUT;
    switch (seat) {
      case 0:
        return { x: ox + offset, y: oy + th / 2 + rim + out, angle: -90 };
      case 2:
        return { x: ox + offset, y: oy - th / 2 - rim - out, angle: 90 };
      case 1:
        return { x: ox + tw / 2 + rim + out, y: oy + offset, angle: 0 };
      default:
        return { x: ox - tw / 2 - rim - out, y: oy + offset, angle: 180 };
    }
  }

  function labelPos(seat: number): { x: number; y: number; rotate: number } {
    const out = rim + unit * 3.0;
    const above = (s: number) => oy - (hands[s]?.length ?? 0) * unit * 0.59 - unit * 0.6;
    switch (seat) {
      case 0:
        return { x: ox, y: oy + th / 2 + out, rotate: 0 };
      case 2:
        return { x: ox, y: oy - th / 2 - out, rotate: 0 };
      case 1:
        return { x: ox + tw / 2 + sideCentre(1) * unit, y: above(1), rotate: 0 };
      default:
        return { x: ox - tw / 2 - sideCentre(3) * unit, y: above(3), rotate: 0 };
    }
  }

  return { unit, W, H, ox, oy, tw, th, rim, handTransform, labelPos };
}
