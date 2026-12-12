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
  showHands: boolean;
  /** centre and angle of tile `i` of `count` in a seat's hand */
  handTransform: (seat: number, i: number, count: number) => Pose;
  /** centre of a seat's label (rotate: degrees, for labels along a side) */
  labelPos: (seat: number) => { x: number; y: number; rotate: number };
}

export function tableGeometry(
  layout: LayoutSettings,
  hands: Tile[][],
  unit: number,
): TableGeometry {
  const table = layout.table ?? DEFAULT_TABLE;
  const showHands = layout.show_hands ?? true;
  const showLabels = layout.show_labels ?? true;
  const band = showHands ? HAND_BAND : showLabels ? 1.2 : 0.5;

  const W = (table.w + 2 * (band + PAD)) * unit;
  const H = (table.h + 2 * (band + PAD)) * unit;
  const ox = W / 2;
  const oy = H / 2;
  const tw = table.w * unit;
  const th = table.h * unit;
  const rim = unit * 0.38;

  function handTransform(seat: number, i: number, count: number): Pose {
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

  return { unit, W, H, ox, oy, tw, th, rim, showHands, handTransform, labelPos };
}
