import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { UiError, errorMessage } from "./errors";
import i18next, { matchLanguage, resolveLanguage } from "./index";

describe("matchLanguage", () => {
  it("matches exact tags case-insensitively", () => {
    expect(matchLanguage("en")).toBe("en");
    expect(matchLanguage("es-es")).toBe("es-ES");
    expect(matchLanguage("es_ES")).toBe("es-ES");
  });

  it("falls back to the primary language", () => {
    expect(matchLanguage("en-GB")).toBe("en");
    expect(matchLanguage("es-MX")).toBe("es-ES");
    expect(matchLanguage("es")).toBe("es-ES");
  });

  it("returns null for unsupported or missing tags", () => {
    expect(matchLanguage("it-IT")).toBeNull();
    expect(matchLanguage("")).toBeNull();
    expect(matchLanguage(null)).toBeNull();
  });
});

describe("resolveLanguage", () => {
  it("prefers the account, then the device, then the browser", () => {
    expect(resolveLanguage({ user: "es-ES", stored: "en", browser: ["en"] })).toBe("es-ES");
    expect(resolveLanguage({ user: null, stored: "es-ES", browser: ["en"] })).toBe("es-ES");
    expect(resolveLanguage({ stored: null, browser: ["it", "es-AR", "en"] })).toBe("es-ES");
  });

  it("defaults to English", () => {
    expect(resolveLanguage({})).toBe("en");
    expect(resolveLanguage({ user: "fr", browser: ["de"] })).toBe("en");
  });
});

describe("errorMessage", () => {
  it("translates coded API errors with localized params", async () => {
    await i18next.changeLanguage("es-ES");
    const err = new ApiError(422, "move 3: west does not hold 6-4", "domino.not_held", {
      seat: 3,
      tile: [6, 4],
      move: 3,
    });
    expect(errorMessage(err)).toBe("Oeste no tiene la ficha 6-4.");
    await i18next.changeLanguage("en");
    expect(errorMessage(err)).toBe("West does not hold the 6-4.");
  });

  it("translates the reason of an invalid setup", async () => {
    await i18next.changeLanguage("en");
    const err = new ApiError(409, "invalid", "games.invalid_setup", {
      reason: "domino.hand_size",
      seat: 1,
      expected: 7,
      actual: 6,
    });
    expect(errorMessage(err)).toBe("The game setup is invalid: East must hold 7 tiles, and has 6.");
  });

  it("lists validation fields", async () => {
    await i18next.changeLanguage("es-ES");
    const err = new ApiError(422, "", "validation", { fields: ["email", "password"] });
    expect(errorMessage(err)).toBe("Revisa estos campos: correo electrónico y contraseña.");
    await i18next.changeLanguage("en");
  });

  it("falls back to the server message for unknown codes", () => {
    expect(errorMessage(new ApiError(500, "boom", "nope.unknown"))).toBe("boom");
  });

  it("translates UI errors and network failures", () => {
    expect(errorMessage(new UiError("hand.invalidTile", { token: "7-1" }))).toBe(
      '"7-1" is not a tile: numbers go from 0 to 6.',
    );
    expect(errorMessage(new TypeError("Failed to fetch"))).toMatch(/server cannot be reached/);
    expect(errorMessage("weird")).toMatch(/Something went wrong/);
  });
});
