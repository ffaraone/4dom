/** Text on video frames (F4): the app's font, and lines that fit a width. */
import type { Ctx2D } from "./compose";

const FONT = '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const font = (weight: number, size: number) => `${weight} ${size}px ${FONT}`;

/** Lines of `text` that fit in `width` at the current font. */
export function wrap(ctx: Ctx2D, text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
