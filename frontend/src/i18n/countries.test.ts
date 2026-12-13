import { describe, expect, it } from "vitest";
import { COUNTRY_CODES, countries, countryName } from "./countries";
import { flagLoaders } from "../components/CountryFlag";

describe("countries", () => {
  it("names countries in the UI language", () => {
    expect(countryName("ES", "es-ES")).toBe("España");
    expect(countryName("ES", "en")).toBe("Spain");
    expect(countryName("PR", "es-ES")).toBe("Puerto Rico");
  });

  it("sorts by the localised name", () => {
    const names = countries("es-ES").map((c) => c.name);
    expect(names.indexOf("Alemania")).toBeLessThan(names.indexOf("España"));
    expect(names.indexOf("Österreich")).toBe(-1);
    expect(names).toHaveLength(COUNTRY_CODES.length);
  });

  it("has a flag for every country", () => {
    const missing = COUNTRY_CODES.filter((code) => !flagLoaders[code]);
    expect(missing).toEqual([]);
  });
});
