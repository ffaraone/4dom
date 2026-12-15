import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COVER_BACKGROUNDS, coverMeta, initialCover, pickBackground } from "./cover";

const DIR = join(__dirname, "../../assets/covers");

describe("cover backgrounds", () => {
  it("lists every photo in the folder", () => {
    const files = readdirSync(DIR)
      .filter((f) => f.endsWith(".webp"))
      .map((f) => f.replace(/\.webp$/, ""))
      .sort();
    expect(COVER_BACKGROUNDS).toEqual(files);
    expect(files.length).toBeGreaterThanOrEqual(5);
  });

  it("credits every photo, with a free licence", () => {
    const credits = readFileSync(join(DIR, "CREDITS.md"), "utf-8");
    for (const name of COVER_BACKGROUNDS) {
      const row = credits.split("\n").find((l) => l.startsWith(`| \`${name}.webp\``));
      expect(row, name).toBeDefined();
      expect(row, name).toMatch(/CC0|Public domain/);
      expect(row, name).toMatch(/https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });

  it("names them as the server accepts them", () => {
    // backend/app/schemas/video.py: VideoMeta.cover_background
    for (const name of COVER_BACKGROUNDS) expect(name).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
  });

  it("shuffles to another one every time", () => {
    for (const previous of COVER_BACKGROUNDS) {
      for (const r of [0, 0.5, 0.999999]) {
        const next = pickBackground(previous, () => r);
        expect(next).not.toBe(previous);
        expect(COVER_BACKGROUNDS).toContain(next);
      }
    }
  });
});

describe("cover choice", () => {
  it("starts generated, or with none when covers are off", () => {
    expect(initialCover(true, () => 0)).toEqual({
      kind: "generated",
      background: COVER_BACKGROUNDS[0],
    });
    expect(initialCover(false)).toEqual({ kind: "none" });
  });

  it("tells the server its kind, and the background of a generated one", () => {
    expect(coverMeta({ kind: "generated", background: "black-tiles" })).toEqual({
      cover: "generated",
      cover_background: "black-tiles",
    });
    expect(coverMeta({ kind: "upload", image: new Blob() })).toEqual({ cover: "upload" });
    expect(coverMeta({ kind: "none" })).toEqual({ cover: "none" });
  });
});
