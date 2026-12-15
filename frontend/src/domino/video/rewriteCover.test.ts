import { describe, expect, it } from "vitest";
import { avcc, paramSets } from "./rewriteCover";

const hex = (s: string) => Uint8Array.from(s.match(/../g)!, (b) => parseInt(b, 16));
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

// from the F4.18 spike (specs/design/F4-video-export.md): the same encoder settings, as
// Mediabunny wrote them in the source file and as Firefox 132's VideoEncoder hands them out
const FILE = "01640028ffe1001967640028acd940780227e5840000030004007a12003c60c65801000568ebecb22c";
const FIREFOX =
  "016400280301001a6767640028acd940780227e5840000030004007a12003c60c6580100066868ebecb22c";
const CHROME = "01640c28ffe1001467640c28ac18d00f0044fcb37010d0107844235001000468ce3c80fdf8f800";

describe("H.264 decoder configs", () => {
  it("reads the parameter sets of a well-formed avcC", () => {
    const sets = paramSets(hex(FILE))!;
    expect(sets.sps.map(toHex)).toEqual(["67640028acd940780227e5840000030004007a12003c60c658"]);
    expect(sets.pps.map(toHex)).toEqual(["68ebecb22c"]);
    expect(paramSets(hex(CHROME))!.pps.map(toHex)).toEqual(["68ce3c80"]);
  });

  it("reads Firefox's malformed one as the same parameter sets", () => {
    expect(paramSets(hex(FIREFOX))).toEqual(paramSets(hex(FILE)));
  });

  it("writes a clean avcC back", () => {
    expect(toHex(avcc(paramSets(hex(FIREFOX))!))).toBe(FILE);
    // Chrome's ends with the High profile's optional fields, which are not written back
    expect(CHROME.startsWith(toHex(avcc(paramSets(hex(CHROME))!)))).toBe(true);
  });

  it("refuses what is not an avcC", () => {
    expect(paramSets(null)).toBeNull();
    expect(paramSets(hex("0000000167"))).toBeNull();
    expect(paramSets(hex("01640028ffe10099"))).toBeNull(); // truncated
  });
});
