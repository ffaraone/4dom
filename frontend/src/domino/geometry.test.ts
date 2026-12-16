import { describe, expect, it } from "vitest";
import { MAX_LABEL_CHARS, labelName, labelUnits, tableGeometry } from "./geometry";

const hands = [0, 1, 2, 3].map(() => []);

describe("side labels", () => {
  it("never reach the table, however long the name", () => {
    const unit = 10;
    for (const name of ["Al", "Maximiliano", "Maria Fernanda de los Ángeles Rodríguez"]) {
      const g = tableGeometry({}, hands, unit, ["S", name, "N", name]);
      const half = (labelUnits(name) * unit) / 2;
      const east = g.labelPos(1);
      const west = g.labelPos(3);
      // inner edges off the rim, outer edges inside the picture
      expect(east.x - half).toBeGreaterThan(g.ox + g.tw / 2 + g.rim);
      expect(west.x + half).toBeLessThan(g.ox - g.tw / 2 - g.rim);
      expect(east.x + half).toBeLessThanOrEqual(g.W);
      expect(west.x - half).toBeGreaterThanOrEqual(0);
    }
  });

  it("keep a short name over its hand", () => {
    const g = tableGeometry({}, hands, 10, ["S", "Al", "N", "Bo"]);
    expect(Math.abs(g.labelPos(1).x - g.handTransform(1, 0, 1).x)).toBeLessThan(10 * 0.2);
  });

  it("cut very long names", () => {
    expect([...labelName("x".repeat(40))]).toHaveLength(MAX_LABEL_CHARS);
    expect(labelName("  Ana ")).toBe("Ana");
  });
});
