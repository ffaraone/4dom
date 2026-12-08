import { describe, expect, it } from "vitest";
import type { LayoutSettings } from "../api/types";
import {
  ALL_VISIBLE,
  type Visibility,
  effectiveVisibility,
  matchPreset,
  preset,
  visibleHands,
} from "./visibility";

describe("visibleHands", () => {
  it("defaults to all visible", () => {
    expect(visibleHands({})).toEqual(ALL_VISIBLE);
  });

  it("reads the saved setting", () => {
    expect(visibleHands({ visible_hands: [true, false, true, false] })).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });

  it("ignores a malformed setting", () => {
    const bad = { visible_hands: [true, false] } as unknown as LayoutSettings;
    expect(visibleHands(bad)).toEqual(ALL_VISIBLE);
    const notBool = { visible_hands: [1, 0, 1, 0] } as unknown as LayoutSettings;
    expect(visibleHands(notBool)).toEqual(ALL_VISIBLE);
  });

  it("returns a copy", () => {
    const v = visibleHands({});
    v[0] = false;
    expect(ALL_VISIBLE[0]).toBe(true);
  });
});

describe("preset", () => {
  it("all and none", () => {
    expect(preset("all")).toEqual([true, true, true, true]);
    expect(preset("none")).toEqual([false, false, false, false]);
  });

  it("one player's view shows that seat only", () => {
    expect(preset("seat", 0)).toEqual([true, false, false, false]);
    expect(preset("seat", 1)).toEqual([false, true, false, false]);
    expect(preset("seat", 2)).toEqual([false, false, true, false]);
    expect(preset("seat", 3)).toEqual([false, false, false, true]);
  });

  it("one pair's view shows the seat and its partner", () => {
    expect(preset("pair", 0)).toEqual([true, false, true, false]);
    expect(preset("pair", 2)).toEqual([true, false, true, false]);
    expect(preset("pair", 1)).toEqual([false, true, false, true]);
    expect(preset("pair", 3)).toEqual([false, true, false, true]);
  });
});

describe("matchPreset", () => {
  it("round-trips every preset", () => {
    expect(matchPreset(preset("all"))).toEqual({ kind: "all" });
    expect(matchPreset(preset("none"))).toEqual({ kind: "none" });
    for (const seat of [0, 1, 2, 3]) {
      expect(matchPreset(preset("seat", seat))).toEqual({ kind: "seat", seat });
      expect(matchPreset(preset("pair", seat))).toEqual({ kind: "pair", seat: seat % 2 });
    }
  });

  it("returns null for a custom mix", () => {
    expect(matchPreset([true, true, false, false])).toBeNull();
    expect(matchPreset([true, true, true, false])).toBeNull();
  });
});

describe("effectiveVisibility", () => {
  const hidden: Visibility = [true, false, false, false];

  it("setup and play always show every hand", () => {
    expect(effectiveVisibility(hidden, { tab: "setup", reveal: false })).toEqual(ALL_VISIBLE);
    expect(effectiveVisibility(hidden, { tab: "play", reveal: false })).toEqual(ALL_VISIBLE);
  });

  it("display follows the setting", () => {
    expect(effectiveVisibility(hidden, { tab: "display", reveal: false })).toEqual(hidden);
  });

  it("reveal shows every hand on display", () => {
    expect(effectiveVisibility(hidden, { tab: "display", reveal: true })).toEqual(ALL_VISIBLE);
  });

  it("replay follows the setting, and reveal shows every hand (F3.7)", () => {
    expect(effectiveVisibility(hidden, { tab: "replay", reveal: false })).toEqual(hidden);
    expect(effectiveVisibility(hidden, { tab: "replay", reveal: true })).toEqual(ALL_VISIBLE);
  });
});
