import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND, LOGO_BOX, iconMarkup, logoMarkup } from "./brand";

const read = (path: string) => readFileSync(resolve(__dirname, path), "utf-8");

/** The corners of every tile (the face, its shadow and the outline), in the logo's units. */
function tileCorners(svg: string): [number, number][] {
  const tile =
    /<g transform="translate\(([-\d.]+),([-\d.]+)\)(?: scale\(([\d.]+)\))? rotate\(([-\d.]+)\)"><rect x="-43/g;
  const corners: [number, number][] = [];
  for (const m of svg.matchAll(tile)) {
    const [tx, ty, s, a] = [
      Number(m[1]),
      Number(m[2]),
      Number(m[3] ?? 1),
      (Number(m[4]) * Math.PI) / 180,
    ];
    for (const [x, y] of [
      [-52.5, -94.5],
      [59.5, -94.5],
      [-52.5, 101.5],
      [59.5, 101.5],
    ]) {
      corners.push([
        tx + s * (x * Math.cos(a) - y * Math.sin(a)),
        ty + s * (x * Math.sin(a) + y * Math.cos(a)),
      ]);
    }
  }
  return corners;
}

describe("the Capicúa logo", () => {
  it("has the icon as the favicon", () => {
    expect(read("../../public/favicon.svg")).toBe(read("./capicua-icon.svg"));
  });

  it("is cropped to its seven tiles, without cutting any", () => {
    const corners = tileCorners(read("./capicua-logo.svg"));
    expect(corners).toHaveLength(7 * 4);
    for (const [x, y] of corners) {
      expect(x).toBeGreaterThanOrEqual(LOGO_BOX.x);
      expect(x).toBeLessThanOrEqual(LOGO_BOX.x + LOGO_BOX.w);
      expect(y).toBeGreaterThanOrEqual(LOGO_BOX.y);
      expect(y).toBeLessThanOrEqual(LOGO_BOX.y + LOGO_BOX.h);
    }
    const { x, y, w, h } = LOGO_BOX;
    expect(logoMarkup()).toContain(`viewBox="${x} ${y} ${w} ${h}"`);
  });

  it("can be drawn at a given size", () => {
    expect(logoMarkup(100)).toMatch(/<svg [^>]*width="342.4" height="100"/);
    expect(iconMarkup(64)).toMatch(/<svg [^>]*width="64" height="64"/);
    expect(iconMarkup()).toBe(read("./capicua-icon.svg"));
  });

  it("has a short form", () => {
    expect(BRAND.short).toBe("KPQA");
  });
});
