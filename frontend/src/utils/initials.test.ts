import { describe, expect, it } from "vitest";
import { initials } from "./initials";

describe("initials", () => {
  it("takes the first and last words", () => {
    expect(initials("Ana María López")).toBe("AL");
  });
  it("uses two letters of a single word", () => {
    expect(initials("ana")).toBe("AN");
  });
  it("copes with blanks", () => {
    expect(initials("  ")).toBe("?");
    expect(initials("x")).toBe("X");
  });
});
