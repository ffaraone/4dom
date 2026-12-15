/** F4.15–F4.16 check (dev only), run by spike/run_cover_check.py: stills of each cover and one
 * export with a cover, to look at and to check the key frame at 3 s. */
import i18next from "i18next";
import type { Game } from "../src/api/types";
import { DEFAULT_REPLAY } from "../src/domino/playback";
import fixture from "../src/domino/replay-fixture.json";
import { COVER_BACKGROUNDS, loadCoverArt } from "../src/domino/video/cover";
import { drawStill, exportVideo } from "../src/domino/video/exportVideo";
import { preset } from "../src/domino/visibility";
import { formatters } from "../src/i18n/format";
import "../src/i18n";

const out: Record<string, unknown> = {};
const files: Record<string, Blob> = {};
const w = window as unknown as Record<string, unknown>;
w.__out = out;

async function b64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
w.__files = async () => {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(files)) o[k] = await b64(v);
  return o;
};

const blobOf = (c: OffscreenCanvas, type = "image/jpeg") => c.convertToBlob({ type, quality: 0.9 });

/** a stand-in profile photo and a stand-in uploaded picture */
async function pictures() {
  const a = new OffscreenCanvas(512, 512);
  const ctx = a.getContext("2d")!;
  const g = ctx.createRadialGradient(256, 200, 20, 256, 256, 300);
  g.addColorStop(0, "#f4c27a");
  g.addColorStop(1, "#7a3b1d");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = "#2b1a10";
  ctx.beginPath();
  ctx.arc(256, 210, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(140, 330, 232, 200);
  const u = new OffscreenCanvas(1920, 1080);
  const uc = u.getContext("2d")!;
  const ug = uc.createLinearGradient(0, 0, 1920, 1080);
  ug.addColorStop(0, "#1e3a8a");
  ug.addColorStop(1, "#f59e0b");
  uc.fillStyle = ug;
  uc.fillRect(0, 0, 1920, 1080);
  uc.fillStyle = "#ffffff";
  uc.font = "bold 160px sans-serif";
  uc.textAlign = "center";
  uc.fillText("MY PICTURE", 960, 600);
  return { avatar: URL.createObjectURL(await blobOf(a)), upload: await blobOf(u) };
}

w.__run = async (lang: string) => {
  await i18next.changeLanguage(lang);
  const games = (fixture as unknown as { games: { game: Game }[] }).games.map((s) => s.game);
  const g = {
    ...games[0],
    title: "Final de la liga: la capicúa de Marta",
    players: ["Ana", "Luis", "Marta", "Pablo"],
  };
  const { avatar, upload } = await pictures();
  const base = (orientation: "landscape" | "portrait", range: [number, number]) => ({
    game: g,
    layout: g.layout,
    visibility: [...preset("all")],
    replay: { ...DEFAULT_REPLAY, speed: 2 },
    options: { orientation, range, titleCard: true, endCard: true, captions: true, countdown: true },
    t: i18next.t,
    fmt: formatters(lang),
  });
  const n = g.moves.length;
  const cases = [
    ["generated-photo", { kind: "generated", background: COVER_BACKGROUNDS[3] }, avatar, [0, n]],
    ["generated-initials", { kind: "generated", background: COVER_BACKGROUNDS[4] }, null, [5, 12]],
    ["generated-missing", { kind: "generated", background: "nope" }, null, [0, n]],
    ["upload", { kind: "upload", image: upload }, null, [0, n]],
  ] as const;
  for (const orientation of ["landscape", "portrait"] as const) {
    for (const [name, choice, avatarUrl, range] of cases) {
      const art = await loadCoverArt(choice, { name: "Marta Rodríguez", avatar_url: avatarUrl }, [
        { name: "Marta Rodríguez", avatar_url: avatar },
        { name: "Luis Pérez", avatar_url: null },
        { name: "Ana Gómez", avatar_url: avatar },
      ]);
      const args = { ...base(orientation, [...range] as [number, number]), cover: art };
      for (const t of [0, 2.8]) {
        const canvas = document.createElement("canvas");
        await drawStill(canvas, args, t);
        files[`${orientation}-${name}-${t}-${lang}.png`] = await new Promise<Blob>((r) =>
          canvas.toBlob((b) => r(b!), "image/png"),
        );
      }
    }
  }
  const art = await loadCoverArt(
    { kind: "generated", background: COVER_BACKGROUNDS[0] },
    { name: "Marta Rodríguez", avatar_url: avatar },
  );
  const t0 = performance.now();
  try {
    const blob = await exportVideo(
      { ...base("landscape", [0, 8]), cover: art },
      () => {},
      new AbortController().signal,
    );
    files[`export-${lang}.mp4`] = blob;
    out.export = { ms: Math.round(performance.now() - t0), bytes: blob.size };
  } catch (e) {
    out.export = { error: String(e) };
  }
  out.done = true;
};
