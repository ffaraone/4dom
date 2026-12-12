import { describe, expect, it } from "vitest";
import { DEFAULT_VIDEO, videoSettings } from "./settings";

describe("videoSettings", () => {
  it("fills in the defaults", () => {
    expect(videoSettings(null)).toEqual(DEFAULT_VIDEO);
    expect(videoSettings({ orientation: "portrait" })).toEqual({
      ...DEFAULT_VIDEO,
      orientation: "portrait",
    });
  });

  it("replaces unknown values", () => {
    const bad = {
      orientation: "square",
      captions: "yes",
      pip_corner: "middle",
      pause_mark: 1,
    } as never;
    expect(videoSettings(bad)).toEqual(DEFAULT_VIDEO);
  });
});
