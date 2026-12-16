/**
 * The platform's name and logo: **Capicúa** (KPQA for short, "ka-pi-qu-a").
 *
 * In domino a *capicúa* is going out with a tile that fits both ends of the line; the word
 * also means a palindrome. The logo spells the word with seven tiles, a letter on the top half
 * and pips on the bottom one; the "ú" tile is raised and carries its accent as a small red
 * tile. The icon is that "ú" tile alone on the felt.
 *
 * The SVG files next to this module are the sources, used as they are:
 * - `capicua-logo.svg`: the wordmark on a transparent background (app, video);
 * - `capicua-logo-on-felt.svg`: the same on the green felt (channel art, thumbnails);
 * - `capicua-icon.svg`: the square icon; `public/favicon.svg` is a copy (a test keeps them
 *   equal);
 * - `capicua-pick.svg`: the seal of a *Capicúa Pick* (a game or video an admin chose): a brass
 *   rosette with red ribbons around the icon's "ú" tile on the felt.
 */
import iconSvg from "./capicua-icon.svg?raw";
import logoSvg from "./capicua-logo.svg?raw";
import pickSvg from "./capicua-pick.svg?raw";

export const BRAND = {
  name: "Capicúa",
  short: "KPQA",
} as const;

/** The felt of the logo's background and the icon. */
export const BRAND_FELT = "#0F6B4F";

/**
 * The part of the logo's 900×300 canvas the tiles cover, with a small margin: the logo is
 * drawn cropped to it, so it lines up with what is around it.
 */
export const LOGO_BOX = { x: 26, y: 26, w: 856, h: 250 } as const;
export const LOGO_ASPECT = LOGO_BOX.w / LOGO_BOX.h;

const ORIGINAL_SIZE = 'viewBox="0 0 900 300" width="900" height="300"';
const ICON_SIZE = 'viewBox="0 0 256 256" width="256" height="256"';

/** The logo's SVG markup, cropped to the tiles; with `height`, drawn that many pixels high. */
export function logoMarkup(height?: number): string {
  const { x, y, w, h } = LOGO_BOX;
  const size = height ? ` width="${height * LOGO_ASPECT}" height="${height}"` : "";
  return logoSvg.replace(ORIGINAL_SIZE, `viewBox="${x} ${y} ${w} ${h}"${size}`);
}

/** The icon's SVG markup, `size` pixels square when given. */
export function iconMarkup(size?: number): string {
  return size
    ? iconSvg.replace(ICON_SIZE, `viewBox="0 0 256 256" width="${size}" height="${size}"`)
    : iconSvg;
}

/** A URL an `<img>` can show, for SVG markup. */
export const svgUrl = (markup: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

/** The Capicúa Pick seal, for an `<img>`. */
export const PICK_SEAL_URL = svgUrl(pickSvg);

/**
 * The logo's drawing, to put inside another SVG (the backs of the table's tiles): no `<svg>`,
 * title or metadata, its ids prefixed with `prefix` so they cannot clash with the host's, and
 * moved so the tiles' box (`LOGO_BOX`) is centred on the origin.
 */
export function logoInlineMarkup(prefix: string): string {
  const inner = logoSvg
    .replace(/<metadata>[\s\S]*?<\/metadata>/, "")
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/<title>[\s\S]*?<\/title>/, "")
    .replace(/\bid="([^"]+)"/g, `id="${prefix}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`);
  const { x, y, w, h } = LOGO_BOX;
  return `<g transform="translate(${-(x + w / 2)} ${-(y + h / 2)})">${inner}</g>`;
}
