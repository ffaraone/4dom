import { describe, expect, it } from "vitest";
import { FLIGHT_EASING, cubicBezier, flightEase, flightPose, flightTurn } from "./flight";

describe("cubicBezier", () => {
  it("starts at 0, ends at 1 and never goes back", () => {
    expect(flightEase(0)).toBe(0);
    expect(flightEase(1)).toBe(1);
    let last = 0;
    for (let x = 0.01; x <= 1; x += 0.01) {
      const y = flightEase(x);
      expect(y).toBeGreaterThanOrEqual(last);
      last = y;
    }
  });

  it("is the identity for a linear curve", () => {
    const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
    for (const x of [0.1, 0.33, 0.5, 0.9]) expect(linear(x)).toBeCloseTo(x, 5);
  });

  it("matches the CSS easing the Replay tab uses (ease-out: ahead of linear)", () => {
    expect(FLIGHT_EASING).toBe("cubic-bezier(0.3, 0.7, 0.4, 1)");
    // a fast start: well past halfway at half time
    expect(flightEase(0.5)).toBeGreaterThan(0.75);
    expect(flightEase(0.5)).toBeLessThan(0.95);
  });
});

describe("flightTurn", () => {
  it("turns the short way round", () => {
    expect(flightTurn(-90, 0)).toBe(-90);
    expect(flightTurn(180, 0)).toBe(-180);
    expect(flightTurn(90, 270)).toBe(-180);
    expect(flightTurn(-90, 180)).toBe(90);
    expect(flightTurn(10, 350)).toBe(20);
  });
});

describe("flightPose", () => {
  const from = { x: 100, y: 500, angle: -90, scale: 1 };
  const to = { x: 400, y: 200, angle: 0, scale: 0.8 };

  it("starts in the hand and lands on the line", () => {
    const start = flightPose(from, to, 0);
    expect(start.x).toBeCloseTo(100);
    expect(start.y).toBeCloseTo(500);
    expect(start.angle).toBeCloseTo(-90);
    expect(start.scale).toBeCloseTo(1);
    expect(flightPose(from, to, 1)).toEqual(to);
  });

  it("follows the easing in between", () => {
    const e = flightEase(0.5);
    const mid = flightPose(from, to, 0.5);
    expect(mid.x).toBeCloseTo(100 + 300 * e);
    expect(mid.y).toBeCloseTo(500 - 300 * e);
    expect(mid.angle).toBeCloseTo(-90 * (1 - e));
    expect(mid.scale).toBeCloseTo(1 + (0.8 - 1) * e);
  });

  it("clamps the progress", () => {
    expect(flightPose(from, to, -1)).toEqual(flightPose(from, to, 0));
    expect(flightPose(from, to, 2)).toEqual(to);
  });
});
