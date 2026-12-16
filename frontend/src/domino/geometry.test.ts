import { describe, expect, it } from "vitest";
import {
  HAND_EDGE,
  LABEL_HALF,
  MAX_LABEL_CHARS,
  labelName,
  labelUnits,
  tableGeometry,
} from "./geometry";

describe("seat labels", () => {
  const g = tableGeometry({}, 10);

  it("sit between the rim and the hand, with room for the highlight", () => {
    const unit = 10;
    const east = g.labelPos(1);
    const west = g.labelPos(3);
    expect([east.rotate, west.rotate]).toEqual([-90, 90]);
    expect(east.y).toBe(g.oy);
    const half = LABEL_HALF * unit;
    // the highlight clears the rim...
    expect(east.x - half).toBeGreaterThan(g.ox + g.tw / 2 + g.rim);
    expect(west.x + half).toBeLessThan(g.ox - g.tw / 2 - g.rim);
    // ... and the hand (a side tile is two units long)
    expect(east.x + half).toBeLessThan(g.handTransform(1, 0, 7).x - unit);
    expect(west.x - half).toBeGreaterThan(g.handTransform(3, 0, 7).x + unit);
    // the hand stays inside the picture
    expect(g.handTransform(1, 0, 7).x + unit).toBeLessThanOrEqual(g.W);
    expect(g.handTransform(3, 0, 7).x - unit).toBeGreaterThanOrEqual(0);
  });

  it("sit between the rim and the hand at north and south too", () => {
    const unit = 10;
    const half = LABEL_HALF * unit;
    const south = g.labelPos(0);
    const north = g.labelPos(2);
    expect([south.rotate, north.rotate]).toEqual([0, 0]);
    expect(south.y - half).toBeGreaterThan(g.oy + g.th / 2 + g.rim);
    expect(north.y + half).toBeLessThan(g.oy - g.th / 2 - g.rim);
    // a south or north tile stands upright, two units long
    expect(south.y + half).toBeLessThan(g.handTransform(0, 0, 7).y - unit);
    expect(north.y - half).toBeGreaterThan(g.handTransform(2, 0, 7).y + unit);
    expect(g.handTransform(0, 0, 7).y + unit).toBeLessThanOrEqual(g.H);
    expect(g.handTransform(2, 0, 7).y - unit).toBeGreaterThanOrEqual(0);
  });

  it("leave room under south's hand for the thinking legend", () => {
    // the legend's centre line is a quarter unit past the hand; its text is 0.28 units high
    const bottom = g.oy + g.th / 2 + g.rim + (HAND_EDGE + 0.25 + 0.14) * 10;
    expect(bottom).toBeLessThanOrEqual(g.H);
  });

  it("fit along the side even for the longest name", () => {
    expect(labelUnits("x".repeat(60)) * 10).toBeLessThan(g.th);
  });

  it("cut very long names", () => {
    expect([...labelName("x".repeat(40))]).toHaveLength(MAX_LABEL_CHARS);
    expect(labelName("  Ana ")).toBe("Ana");
  });
});
