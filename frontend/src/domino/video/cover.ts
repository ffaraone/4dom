/**
 * Video covers (F4.15–F4.17): what a video's first 3 seconds show, in place of the title card,
 * and so its poster too.
 *
 * - `generated`: a background photo from `assets/covers/` (CC0 or public domain, see its
 *   CREDITS.md), darkened, with the author's avatar, the title, the pairs, the date and the
 *   logo.
 * - `upload`: the author's picture, cropped to the frame, with the logo, the title and the
 *   game's authors (their photos or initials, and names) over it.
 *
 * The choice (`CoverChoice`) is what the set up view holds; `loadCoverArt` turns it into the
 * bitmaps the compositor draws (`CoverArt`), and `drawCover` draws them.
 */
import type { Orientation, VideoCoverKind, VideoMeta } from "../../api/types";
import { BRAND_FELT } from "../../brand/brand";
import { initials } from "../../utils/initials";
import type { Ctx2D } from "./compose";
import { font, wrap } from "./text";

export type CoverChoice =
  | { kind: "none" }
  | { kind: "generated"; background: string }
  /** the picture as cropped to the video's frame; null until one is picked */
  | { kind: "upload"; image: Blob | null };

export type CoverArt =
  | {
      kind: "generated";
      /** null when the photo could not be loaded: the brand's felt instead */
      background: ImageBitmap | null;
      /** null without a profile photo: the initials instead */
      avatar: ImageBitmap | null;
      author: string;
    }
  | { kind: "upload"; image: ImageBitmap; authors: CoverPerson[] };

/** Someone shown on a cover: a photo, or the initials when there is none. */
export interface CoverPerson {
  name: string;
  avatar: ImageBitmap | null;
}

/** At most this many authors' photos on an uploaded cover (all the names are written). */
export const MAX_COVER_AVATARS = 4;

export interface CoverAuthor {
  name: string;
  avatar_url?: string | null;
}

/** What the generated cover writes, in the video's language. */
export interface CoverInfo {
  title: string;
  pairs: { label: string; color: string }[];
  /** the game's date, and "Moves 5–20" when the range is not the whole hand */
  details: string[];
}

// the photos are loaded on demand: none is in the main bundle
const files = import.meta.glob<string>("../../assets/covers/*.webp", {
  query: "?url",
  import: "default",
});
const loaders = new Map(
  Object.entries(files).map(([path, load]) => [path.replace(/^.*\/|\.webp$/g, ""), load]),
);

/** The names of the background photos (the file names without `.webp`), sorted. */
export const COVER_BACKGROUNDS: readonly string[] = [...loaders.keys()].sort();

/** A background at random, never `previous` (so *Shuffle* always changes it). */
export function pickBackground(previous?: string | null, random: () => number = Math.random) {
  const others = COVER_BACKGROUNDS.filter((b) => b !== previous);
  const pool = others.length ? others : COVER_BACKGROUNDS;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

/** The URL of a background photo, or null for a name that is not in the set. */
export async function backgroundUrl(name: string): Promise<string | null> {
  const load = loaders.get(name);
  return load ? load() : null;
}

async function bitmapFrom(url: string): Promise<ImageBitmap | null> {
  try {
    const r = await fetch(url, { credentials: "same-origin" });
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob());
  } catch {
    return null;
  }
}

/** The bitmaps a choice needs; null for no cover. A photo that fails is left out. */
export async function loadCoverArt(
  choice: CoverChoice,
  author: CoverAuthor,
  /** the game's authors, for an uploaded cover */
  authors: CoverAuthor[] = [],
): Promise<CoverArt | null> {
  if (choice.kind === "none") return null;
  if (choice.kind === "upload") {
    if (!choice.image) return null;
    const [image, ...avatars] = await Promise.all([
      createImageBitmap(choice.image),
      ...authors.map((p, i) =>
        p.avatar_url && i < MAX_COVER_AVATARS ? bitmapFrom(p.avatar_url) : null,
      ),
    ]);
    return {
      kind: "upload",
      image,
      authors: authors.map((p, i) => ({ name: p.name, avatar: avatars[i] ?? null })),
    };
  }
  const url = await backgroundUrl(choice.background);
  const [background, avatar] = await Promise.all([
    url ? bitmapFrom(url) : null,
    author.avatar_url ? bitmapFrom(author.avatar_url) : null,
  ]);
  return { kind: "generated", background, avatar, author: author.name };
}

export function closeCoverArt(art: CoverArt | null | undefined) {
  if (!art) return;
  if (art.kind === "upload") {
    art.image.close();
    for (const p of art.authors) p.avatar?.close();
  } else {
    art.background?.close();
    art.avatar?.close();
  }
}

/** The cover a new video starts with: a generated one, unless the user turned covers off. */
export function initialCover(on: boolean, random: () => number = Math.random): CoverChoice {
  return on ? { kind: "generated", background: pickBackground(null, random) } : { kind: "none" };
}

/** What the upload says about the cover. */
export function coverMeta(choice: CoverChoice): Pick<VideoMeta, "cover" | "cover_background"> {
  return choice.kind === "generated"
    ? { cover: "generated", cover_background: choice.background }
    : { cover: choice.kind satisfies VideoCoverKind };
}

/** The frame's shape for a picture to crop to: 16:9 or 9:16. */
export const coverAspect = (orientation: Orientation) =>
  orientation === "portrait" ? 9 / 16 : 16 / 9;

/** `img` scaled to fill `w`×`h` at (x, y), centred, cropped. */
function fill(ctx: Ctx2D, img: ImageBitmap, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/** A round photo (or the initials on felt) of diameter `d` centred on (cx, cy), in a ring. */
function drawAvatar(
  ctx: Ctx2D,
  person: CoverPerson,
  cx: number,
  cy: number,
  d: number,
  ring: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
  ctx.clip();
  if (person.avatar) fill(ctx, person.avatar, cx - d / 2, cy - d / 2, d, d);
  else {
    ctx.fillStyle = BRAND_FELT;
    ctx.fillRect(cx - d / 2, cy - d / 2, d, d);
    ctx.fillStyle = "#ffffff";
    ctx.font = font(700, Math.round(d * 0.36));
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials(person.name), cx, cy + d * 0.02);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
  ctx.lineWidth = ring;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.stroke();
}

/** A vertical shade from `from` to `to` (y), transparent to `alpha` black. */
function shade(ctx: Ctx2D, w: number, from: number, to: number, alpha: number) {
  const g = ctx.createLinearGradient(0, from, 0, to);
  g.addColorStop(0, "rgba(0, 0, 0, 0)");
  g.addColorStop(1, `rgba(0, 0, 0, ${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, Math.min(from, to), w, Math.abs(to - from));
}

/** The uploaded picture, with the logo on top and the title and authors at the bottom. */
function drawUploaded(
  ctx: Ctx2D,
  size: { w: number; h: number },
  art: Extract<CoverArt, { kind: "upload" }>,
  info: CoverInfo,
  brand: BrandDrawer,
) {
  const { w, h } = size;
  const portrait = h > w;
  fill(ctx, art.image, 0, 0, w, h);
  // shades so the words read on any picture (portrait keeps clear of a phone's controls)
  shade(ctx, w, portrait ? 520 : 300, 0, 0.55);
  shade(ctx, w, h - (portrait ? 820 : 480), h, 0.8);

  const logoH = portrait ? 130 : 100;
  brand(ctx, w / 2, portrait ? 200 : 60, logoH);

  const cx = w / 2;
  const maxW = w - (portrait ? 140 : 360);
  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // the authors, at the bottom: their photos side by side, overlapping, then the names
  const rowY = h - (portrait ? 250 : 100);
  const d = portrait ? 96 : 76;
  const shown = art.authors.slice(0, MAX_COVER_AVATARS);
  const names = art.authors.map((p) => p.name).join(", ");
  const nameSize = portrait ? 40 : 34;
  ctx.font = font(600, nameSize);
  if (shown.length) {
    const step = d * 0.72;
    const photosW = d + step * (shown.length - 1);
    const gap = 24;
    const namesW = Math.min(ctx.measureText(names).width, maxW - photosW - gap);
    let x = cx - (photosW + gap + namesW) / 2 + d / 2;
    ctx.save();
    ctx.shadowColor = "transparent";
    for (const p of shown) {
      drawAvatar(ctx, p, x, rowY, d, portrait ? 5 : 4);
      x += step;
    }
    ctx.restore();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(names, x - step + d / 2 + gap, rowY + 2, namesW);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
  }

  // the title above them, at most 2 lines
  const titleSize = portrait ? 76 : 64;
  const lh = Math.round(titleSize * 1.15);
  ctx.font = font(700, titleSize);
  const lines = wrap(ctx, info.title, maxW).slice(0, 2);
  let y = rowY - (shown.length ? d / 2 + (portrait ? 56 : 44) : 0) - (lines.length - 1) * lh;
  for (const line of lines) {
    ctx.fillText(line, cx, y, maxW);
    y += lh;
  }
}

/** Draws the logo `h` high, centred on x, with its top at y (the compositor's). */
export type BrandDrawer = (ctx: Ctx2D, x: number, y: number, h: number) => void;

/**
 * Draw the cover over the whole frame at `opacity` (it fades into the table at its end).
 * The context is restored as it was.
 */
export function drawCover(
  ctx: Ctx2D,
  size: { w: number; h: number },
  art: CoverArt,
  info: CoverInfo,
  brand: BrandDrawer,
  opacity = 1,
) {
  const { w, h } = size;
  const portrait = h > w;
  const alpha = (x: number) => (ctx.globalAlpha = opacity * x);
  ctx.save();
  alpha(1);

  if (art.kind === "upload") {
    drawUploaded(ctx, size, art, info, brand);
    ctx.restore();
    return;
  }

  // the photo, darkened (more at the bottom, where the text is)
  if (art.background) fill(ctx, art.background, 0, 0, w, h);
  else {
    ctx.fillStyle = BRAND_FELT;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = "rgba(4, 18, 12, 0.6)";
  ctx.fillRect(0, 0, w, h);
  const shade = ctx.createLinearGradient(0, h * 0.35, 0, h);
  shade.addColorStop(0, "rgba(0, 0, 0, 0)");
  shade.addColorStop(1, "rgba(0, 0, 0, 0.45)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  // the logo heads it
  const logoH = portrait ? 150 : 115;
  brand(ctx, w / 2, portrait ? 230 : 84, logoH);

  // the author: photo or initials, in a ring
  const d = portrait ? 300 : 230;
  const cx = w / 2;
  const cy = portrait ? 770 : 440;
  drawAvatar(ctx, { name: art.author, avatar: art.avatar }, cx, cy, d, portrait ? 8 : 6);

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  const maxW = w - (portrait ? 140 : 360);
  let y = cy + d / 2 + (portrait ? 90 : 70);
  ctx.font = font(600, portrait ? 44 : 36);
  alpha(0.85);
  ctx.fillText(art.author, cx, y, maxW);
  alpha(1);

  // the title, at most 3 lines
  const titleSize = portrait ? 84 : 72;
  ctx.font = font(700, titleSize);
  y += portrait ? 130 : 100;
  for (const line of wrap(ctx, info.title, maxW).slice(0, 3)) {
    ctx.fillText(line, cx, y, maxW);
    y += Math.round(titleSize * 1.15);
  }

  // the pairs: one line in landscape, one each in portrait
  ctx.font = font(600, portrait ? 42 : 34);
  y += portrait ? 20 : 4;
  const r = portrait ? 13 : 11;
  const dotted = (label: string, color: string, x: number, yy: number) => {
    ctx.beginPath();
    ctx.arc(x - ctx.measureText(label).width / 2 - r - 14, yy - r, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x, yy);
  };
  if (portrait) {
    for (const p of info.pairs) {
      dotted(p.label, p.color, cx, y);
      y += 62;
    }
  } else {
    const widths = info.pairs.map((p) => ctx.measureText(p.label).width + 2 * r + 14);
    const gap = 64;
    let x = cx - (widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1)) / 2;
    info.pairs.forEach((p, i) => {
      // the label is drawn centred: its centre is past the dot
      dotted(p.label, p.color, x + 2 * r + 14 + (widths[i] - 2 * r - 14) / 2, y);
      x += widths[i] + gap;
    });
    y += 58;
  }

  if (info.details.length) {
    ctx.font = font(400, portrait ? 34 : 30);
    alpha(0.75);
    ctx.fillText(info.details.join(" · "), cx, y + (portrait ? 20 : 6), maxW);
  }
  ctx.restore();
}
