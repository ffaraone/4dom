/** F4 PR 1 check (dev only): the real export on the fixture games, for spike/run_export.py. */
import i18next from "i18next";
import type { Game } from "../src/api/types";
import { DEFAULT_REPLAY } from "../src/domino/playback";
import fixture from "../src/domino/replay-fixture.json";
import { exportVideo } from "../src/domino/video/exportVideo";
import { preset } from "../src/domino/visibility";
import { formatters } from "../src/i18n/format";
import "../src/i18n";

const games = (fixture as unknown as { games: { game: Game }[] }).games.map((s) => s.game);
const out: Record<string, unknown> = {};
const files: Record<string, Blob> = {};
const w = window as unknown as Record<string, unknown>;
w.__out = out;

async function b64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
w.__files = async () => {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(files)) o[k] = await b64(v);
  return o;
};

w.__run = async (lang: string) => {
  await i18next.changeLanguage(lang);
  const g = { ...games[0], title: "Sample hand", players: ["Ana", "Luis", "Marta", "Pablo"] };
  const runs = [
    { name: "landscape-2x", orientation: "landscape", range: [0, g.moves.length], vis: preset("seat", 0) },
    { name: "portrait-range", orientation: "portrait", range: [5, 12], vis: preset("all") },
  ] as const;
  for (const r of runs) {
    const t0 = performance.now();
    try {
      const blob = await exportVideo(
        {
          game: g,
          layout: g.layout,
          visibility: [...r.vis],
          replay: { ...DEFAULT_REPLAY, speed: 2 },
          options: {
            orientation: r.orientation,
            range: [...r.range] as [number, number],
            titleCard: true,
            endCard: true,
            captions: true,
            countdown: true,
          },
          t: i18next.t,
          fmt: formatters(lang),
        },
        () => {},
        new AbortController().signal,
      );
      files[`${r.name}-${lang}.mp4`] = blob;
      out[r.name] = { ms: Math.round(performance.now() - t0), bytes: blob.size };
    } catch (e) {
      out[r.name] = { error: String(e) };
    }
  }
  out.done = true;
  (document.getElementById("out") as HTMLElement).textContent = JSON.stringify(out, null, 2);
};
