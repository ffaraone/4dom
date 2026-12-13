import { describe, expect, it } from "vitest";
import { formatters } from "./format";

describe("size", () => {
  // the server counts 1 MB as 1024² bytes; the UI shows the same numbers
  it("picks the unit and keeps one decimal", () => {
    const { size } = formatters("en");
    expect(size(512)).toBe("512 byte");
    expect(size(1536)).toBe("1.5 kB");
    expect(size(300 * 1024 * 1024)).toBe("300 MB");
    expect(size(2048 * 1024 * 1024)).toBe("2 GB");
  });

  it("follows the language", () => {
    expect(formatters("es-ES").size(1.25 * 1024 * 1024)).toBe("1,3 MB");
  });
});

describe("decimal", () => {
  it("shows averages with one decimal, in the language's style", () => {
    expect(formatters("en").decimal(4.833)).toBe("4.8");
    expect(formatters("en").decimal(4)).toBe("4.0");
    expect(formatters("es-ES").decimal(4.5)).toBe("4,5");
  });
});
