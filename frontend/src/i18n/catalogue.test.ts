import { describe, expect, it } from "vitest";
import codes from "./error-codes.json";
import en from "./locales/en.json";
import esES from "./locales/es-ES.json";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[key] = v;
    else Object.assign(out, flatten(v, key));
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)/g)].map((m) => m[1]).sort();
const tags = (s: string) => [...s.matchAll(/<\/?(\w+)>/g)].map((m) => m[0]).sort();
/** `win_one` and `win_other` are one key, `win`, with plural forms. */
const base = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, "");

const EN = flatten(en);
const CATALOGUES: Record<string, Record<string, string>> = { "es-ES": flatten(esES) };

describe.each(Object.entries(CATALOGUES))("catalogue %s", (_lang, cat) => {
  it("has the same keys as English", () => {
    expect(Object.keys(cat).sort()).toEqual(Object.keys(EN).sort());
  });

  it("uses the same placeholders and markup as English", () => {
    for (const [key, text] of Object.entries(cat)) {
      const source = EN[key] ?? "";
      expect(placeholders(text), key).toEqual(placeholders(source));
      expect(tags(text), key).toEqual(tags(source));
    }
  });

  it("has no empty translations", () => {
    for (const [key, text] of Object.entries(cat)) expect(text.trim(), key).not.toBe("");
  });
});

describe("plurals", () => {
  it("every plural key has a `one` and an `other` form", () => {
    for (const cat of [EN, ...Object.values(CATALOGUES)]) {
      const plurals = new Set(
        Object.keys(cat)
          .filter((k) => base(k) !== k)
          .map(base),
      );
      for (const key of plurals) {
        expect(cat[`${key}_one`], key).toBeDefined();
        expect(cat[`${key}_other`], key).toBeDefined();
      }
    }
  });
});

describe("error codes", () => {
  it("every backend error code has a translation", () => {
    for (const code of codes.api) expect(EN[`errors.${code}`], code).toBeDefined();
  });

  it("every login redirect code has a translation", () => {
    for (const code of codes.login) expect(EN[`errors.login.${code}`], code).toBeDefined();
  });

  it("thinking letters are not translated, only explained", () => {
    expect(Object.keys(en.thinking)).toEqual(["N", "S", "M", "L"]);
    expect(Object.keys(esES.thinking)).toEqual(["N", "S", "M", "L"]);
  });
});
