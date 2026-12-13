import { describe, expect, it } from "vitest";
import { clampCrop, dragCrop, initialCrop, sourceSquare } from "./crop";

describe("square crop", () => {
  it("starts on the whole short side, centred", () => {
    expect(sourceSquare(800, 600, initialCrop(800, 600))).toEqual([100, 0, 600]);
    expect(sourceSquare(300, 900, initialCrop(300, 900))).toEqual([0, 300, 300]);
  });

  it("zooms into a smaller square around the centre", () => {
    expect(sourceSquare(800, 600, { cx: 400, cy: 300, zoom: 2 })).toEqual([250, 150, 300]);
  });

  it("keeps the square inside the picture and the zoom in range", () => {
    expect(clampCrop(800, 600, { cx: 0, cy: 1000, zoom: 10 })).toEqual({
      cx: 75,
      cy: 525,
      zoom: 4,
    });
    expect(clampCrop(800, 600, { cx: 400, cy: 300, zoom: 0.2 }).zoom).toBe(1);
  });

  it("moves the picture with the pointer", () => {
    // the square is 300 picture px shown in 150 screen px: 1 screen px = 2 picture px
    const crop = dragCrop(800, 600, { cx: 400, cy: 300, zoom: 2 }, 10, -5, 150);
    expect(crop).toEqual({ cx: 380, cy: 310, zoom: 2 });
    // and stops at the edge
    expect(dragCrop(800, 600, initialCrop(800, 600), -1000, 0, 150).cx).toBe(500);
  });
});
