/**
 * Where things are on the table picture, in SVG pixels: the frame, the hands and the player
 * labels. `DominoTable` draws from it, and the video (F4) uses it to fly a tile from a hand to
 * the line without the DOM.
 */
import type { LayoutSettings } from "../api/types";
import { DEFAULT_TABLE } from "./layout";

/** units reserved on each side for a hand + label */
export const HAND_BAND = 3.6;
const PAD = 0.3;
/** a player's name is cut to this many characters on the table */
export const MAX_LABEL_CHARS = 24;
/** average width of a label character, in units (font size 0.4 units, a little generous) */
const LABEL_CHAR = 0.23;
/** half the height of a label's highlight (the player thinking), in units */
export const LABEL_HALF = 0.38;
/** units kept free between the rim, a label and a hand */
const GAP = 0.15;
/** On every side: the rim, then the label (room for its highlight), then the hand. */
const LABEL_OUT = GAP + LABEL_HALF;
/** a hand's tiles point away from the table, two units long: centre one unit past its edge */
const HAND_OUT = LABEL_OUT + LABEL_HALF + GAP + 1;
/** distance from the rim to the outer edge of a hand, in units */
export const HAND_EDGE = HAND_OUT + 1;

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

export function tableGeometry(layout: LayoutSettings, unit: number): TableGeometry {
  const table = layout.table ?? DEFAULT_TABLE;
  const rimUnits = 0.38;

  const W = (table.w + 2 * (HAND_BAND + PAD)) * unit;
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

  /**
   * Between the rim and the hand. East and west run along their side, the tops of the letters
   * towards the table; north and south stay upright.
   */
  function labelPos(seat: number): { x: number; y: number; rotate: number } {
    const out = rim + unit * LABEL_OUT;
    switch (seat) {
      case 0:
        return { x: ox, y: oy + th / 2 + out, rotate: 0 };
      case 2:
        return { x: ox, y: oy - th / 2 - out, rotate: 0 };
      case 1:
        return { x: ox + tw / 2 + out, y: oy, rotate: -90 };
      default:
        return { x: ox - tw / 2 - out, y: oy, rotate: 90 };
    }
  }

  return { unit, W, H, ox, oy, tw, th, rim, handTransform, labelPos };
}
