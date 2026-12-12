/**
 * The path of a tile from a hand to its place in the line (F3, F4). The Replay tab runs it as
 * a Web Animation (`Flight` in Table.tsx); the video computes the same pose for each frame.
 */

export interface FlightPose {
  x: number;
  y: number;
  /** degrees */
  angle: number;
  scale: number;
}

/** CSS `cubic-bezier()` control points of the flight's easing. */
export const FLIGHT_BEZIER = [0.3, 0.7, 0.4, 1] as const;
export const FLIGHT_EASING = `cubic-bezier(${FLIGHT_BEZIER.join(", ")})`;

/** The turn (degrees, −180..180) from the hand's angle to the line's: the short way round. */
export function flightTurn(fromAngle: number, toAngle: number): number {
  return ((((fromAngle - toAngle) % 360) + 540) % 360) - 180;
}

/**
 * A CSS cubic-bezier timing function: x(s) = progress, solved for s by Newton's method with a
 * bisection fallback, then y(s).
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const coord = (a: number, b: number, s: number) =>
    3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  const slope = (a: number, b: number, s: number) =>
    3 * a * (1 - s) ** 2 + 6 * (b - a) * s * (1 - s) + 3 * (1 - b) * s * s;
  return (x: number): number => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let s = x;
    for (let i = 0; i < 8; i++) {
      const err = coord(x1, x2, s) - x;
      if (Math.abs(err) < 1e-7) return coord(y1, y2, s);
      const d = slope(x1, x2, s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0;
    let hi = 1;
    s = x;
    for (let i = 0; i < 40; i++) {
      const v = coord(x1, x2, s);
      if (Math.abs(v - x) < 1e-7) break;
      if (v < x) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return coord(y1, y2, s);
  };
}

export const flightEase = cubicBezier(...FLIGHT_BEZIER);

/**
 * Where the tile is at `progress` (0..1, before easing). The animation interpolates a
 * translate, a rotation from `flightTurn` to 0 and a scale from `from.scale / to.scale` to 1,
 * all around the tile's place in the line; this is the same, in absolute terms.
 */
export function flightPose(from: FlightPose, to: FlightPose, progress: number): FlightPose {
  const e = flightEase(Math.min(1, Math.max(0, progress)));
  const turn = flightTurn(from.angle, to.angle);
  const k0 = from.scale / to.scale;
  return {
    x: from.x + (to.x - from.x) * e,
    y: from.y + (to.y - from.y) * e,
    angle: to.angle + turn * (1 - e),
    scale: to.scale * (k0 + (1 - k0) * e),
  };
}
