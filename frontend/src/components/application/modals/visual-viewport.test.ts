import { describe, expect, it } from "vitest";
import { viewportState } from "./visual-viewport";

describe("viewportState", () => {
  it("sees no keyboard when the visual viewport fills the page", () => {
    expect(viewportState(800, { height: 800, offsetTop: 0, scale: 1 })).toEqual({
      top: 0,
      keyboard: false,
    });
    // the browser's bars coming and going are not a keyboard
    expect(viewportState(800, { height: 740, offsetTop: 0, scale: 1 }).keyboard).toBe(false);
  });

  it("follows the keyboard: shorter, and scrolled down the page", () => {
    expect(viewportState(800, { height: 450, offsetTop: 120.4, scale: 1 })).toEqual({
      top: 120,
      keyboard: true,
    });
  });

  it("ignores a pinch zoom", () => {
    expect(viewportState(800, { height: 300, offsetTop: 200, scale: 2 })).toEqual({
      top: 0,
      keyboard: false,
    });
  });
});
