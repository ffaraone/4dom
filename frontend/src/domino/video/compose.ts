/**
 * Draws the frames of a video (F4) on a canvas, from the `FrameSpec`s of plan.ts.
 *
 * The table is not taken from the page: `DominoTable` is rendered to SVG markup for each
 * picture the video needs (a position, with the thinking glow, the pass bubble, or without
 * the tile in flight), rasterised once to an `ImageBitmap` and kept in a small cache. Each
 * frame then paints that bitmap, the flying tile at its pose (flight.ts, the same path as on
 * the Replay tab), the info strip and the cards with the canvas 2D API.
 */
import type { TFunction } from "i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Game, GameState, LayoutSettings, Orientation } from "../../api/types";
import { SEAT_KEYS, pairOf } from "../../api/types";
import {
  DominoTable,
  PAIR_COLORS,
  type ReplayOverlay,
  THEMES,
  THINKING_COLORS,
} from "../../components/Table";
import { DominoTile, TileDefs } from "../../components/Tile";
import { LOGO_ASPECT, logoMarkup } from "../../brand/brand";
import type { Formatters } from "../../i18n/format";
import { describeMove, playerName, resultText } from "../describe";
import { rasterise } from "../export";
import { type FlightPose, flightPose } from "../flight";
import { tableGeometry } from "../geometry";
import { cachedLayoutLine } from "../layout";
import type { Visibility } from "../visibility";
import { type CoverArt, type CoverInfo, drawCover } from "./cover";
import {
  type Base,
  FRAME,
  type FrameSpec,
  type VideoOptions,
  type VideoPlan,
  baseKey,
} from "./plan";
import { font, wrap } from "./text";

export { FRAME };

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Wait for the app's font, so the first frames are not drawn in a fallback. */
export async function loadFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all(
    [400, 600, 700].map((w) => document.fonts.load(font(w, 32)).catch(() => undefined)),
  );
}

/**
 * Where the table and the info strip go. Landscape: the table on the left, the strip in a
 * column on the right. Portrait: the table upright at full width, the strip under it.
 */
export function frameLayout(orientation: Orientation, tableAspect: number) {
  const { w: FW, h: FH } = FRAME[orientation];
  if (orientation === "landscape") {
    const region = { x: 20, y: 40, w: 1420, h: FH - 80 };
    const w = Math.min(region.w, region.h * tableAspect);
    const h = w / tableAspect;
    const table = { x: region.x + (region.w - w) / 2, y: region.y + (region.h - h) / 2, w, h };
    // the logo heads the info column
    const brand = { x: 1470, y: 56, h: (FW - 1470 - 60) / LOGO_ASPECT };
    const strip = { x: 1470, y: 220, w: FW - 1470 - 60, h: FH - 300 };
    return { table, strip, brand };
  }
  const w = FW - 40;
  const h = w / tableAspect;
  const table = { x: 20, y: 170, w, h };
  const strip = { x: 70, y: table.y + h + 70, w: FW - 140, h: FH - (table.y + h + 70) - 100 };
  // the logo is centred above the table
  const brand = { x: FW / 2, y: 36, h: 110, centred: true };
  return { table, strip, brand };
}

export interface CompositorArgs {
  game: Game;
  layout: LayoutSettings;
  snaps: (GameState | null)[];
  visibility: Visibility;
  options: Pick<VideoOptions, "orientation">;
  /** the range the cards name; a commentary updates it when it stops */
  plan: Pick<VideoPlan, "from" | "to">;
  t: TFunction;
  fmt: Formatters;
  /** table pictures kept (default 6: a plain export goes forward only) */
  cacheSize?: number;
  /** the cover (F4.15) drawn in place of the title card; the caller owns its bitmaps */
  cover?: CoverArt | null;
}

/** The cover (the video's first frame, F4.15) on `canvas`: the set up view's preview. */
export async function drawCoverStill(canvas: HTMLCanvasElement, a: CompositorArgs): Promise<void> {
  await loadFonts();
  const compositor = createCompositor(a);
  try {
    const at = a.plan.from;
    const spec: FrameSpec = {
      card: { kind: "title", opacity: 1 },
      base: { position: at, kind: "rest" },
      position: at,
    };
    await compositor.prepare(spec);
    canvas.width = compositor.size.w;
    canvas.height = compositor.size.h;
    const ctx = canvas.getContext("2d");
    if (ctx) compositor.draw(ctx, spec);
  } finally {
    compositor.dispose();
  }
}

export interface Compositor {
  size: { w: number; h: number };
  /** make the bitmaps a frame needs; cheap when they are cached */
  prepare: (spec: FrameSpec) => Promise<void>;
  /** whether every bitmap `spec` needs is made */
  ready: (spec: FrameSpec) => boolean;
  /** paint a prepared frame */
  draw: (ctx: Ctx2D, spec: FrameSpec) => void;
  /** the title card or the cover alone, over what is on `ctx` (changing a cover, F4.18) */
  drawTitle: (ctx: Ctx2D, opacity: number) => void;
  dispose: () => void;
}

const BASE_CACHE = 6;

/**
 * The camera picture (F4.9) in `rect`: the source cropped to fill it, as a rectangle with
 * rounded corners or a circle, with a thin border.
 */
export function drawPip(
  ctx: Ctx2D,
  source: CanvasImageSource,
  size: { w: number; h: number },
  rect: { x: number; y: number; w: number; h: number },
  shape: "rect" | "circle",
) {
  if (!size.w || !size.h) return;
  const { x, y, w, h } = rect;
  const scale = Math.max(w / size.w, h / size.h);
  const cw = w / scale;
  const ch = h / scale;
  ctx.save();
  ctx.beginPath();
  if (shape === "circle") ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
  else ctx.roundRect(x, y, w, h, 18);
  ctx.save();
  ctx.clip();
  ctx.drawImage(source, (size.w - cw) / 2, (size.h - ch) / 2, cw, ch, x, y, w, h);
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.stroke();
  ctx.restore();
}

export function createCompositor(a: CompositorArgs): Compositor {
  const { game, layout, snaps, visibility, options, plan, t, fmt } = a;
  const cacheSize = a.cacheSize ?? BASE_CACHE;
  const size = FRAME[options.orientation];
  const theme = THEMES[layout.theme ?? "green"];
  const n = game.moves.length;

  // the table at the size it is drawn at: one unit = this many canvas pixels
  // the names the table draws (DominoTable): they size the picture
  const names = [0, 1, 2, 3].map(
    (seat) => game.players[seat] || t(`seatsShort.${SEAT_KEYS[seat]}`),
  );
  const geo1 = tableGeometry(layout, game.hands, 1, names);
  const {
    table: tableRect,
    strip,
    brand: brandSpot,
  } = frameLayout(options.orientation, geo1.W / geo1.H);
  const unit = tableRect.w / geo1.W;
  const geo = tableGeometry(layout, game.hands, unit, names);

  const bases = new Map<string, ImageBitmap>();
  const tiles = new Map<number, ImageBitmap>();
  let logo: ImageBitmap | null = null;
  let backdrop: ImageBitmap | null = null;
  // rasterised once, at the largest size it is drawn at (the title card)
  const LOGO_PX = 240;

  /**
   * The frame's background, made once: the theme's colour, a soft glow of its felt behind the
   * table and a faint grid of pips, so the video does not sit on a flat colour.
   */
  async function makeBackdrop(): Promise<ImageBitmap> {
    const canvas = new OffscreenCanvas(size.w, size.h);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, size.w, size.h);
    const cx = tableRect.x + tableRect.w / 2;
    const cy = tableRect.y + tableRect.h / 2;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(size.w, size.h) * 0.75);
    glow.addColorStop(0, theme.felt[1]);
    glow.addColorStop(1, theme.bg);
    ctx.globalAlpha = theme.bg === "#ffffff" ? 0.6 : 0.22;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size.w, size.h);
    // pips in a loose diagonal grid
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = theme.text;
    const step = 48;
    for (let y = step / 2, row = 0; y < size.h; y += step, row++) {
      for (let x = row % 2 ? step : step / 2; x < size.w; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    return createImageBitmap(canvas);
  }

  /** The logo (the word in tiles), `h` high. Left-aligned at x, or centred on it. */
  function drawBrand(ctx: Ctx2D, x: number, y: number, h: number, centred = false) {
    if (!logo) return;
    const w = h * LOGO_ASPECT;
    ctx.drawImage(logo, centred ? x - w / 2 : x, y, w, h);
  }

  function baseSvg(b: Base): string {
    const snap = snaps[b.position] ?? null;
    let state = snap;
    let replay: ReplayOverlay | undefined;
    if (b.kind === "think" && b.seat !== undefined) replay = { thinking: { seat: b.seat } };
    if ((b.kind === "move" || b.kind === "pass") && snap && b.seat !== undefined) {
      // the table after the move, with the mover still marked as the one to play
      state = { ...snap, current_seat: b.seat };
      replay = b.kind === "pass" ? { pass: { seat: b.seat } } : { hidden: b.hidden };
    }
    return renderToStaticMarkup(
      createElement(DominoTable, {
        game,
        state,
        layout,
        unit,
        visibility: b.faceUp ?? visibility,
        replay,
        transparent: true,
      }),
    );
  }

  /** One tile at 1:1 (hand size), centred, with room for its shadow. */
  const TILE_BOX = { w: 2.4, h: 1.4 };
  function tileSvg(index: number): string {
    const placed = game.state?.placed.find((p) => p.index === index);
    const [left, right] = placed?.tile ?? [0, 0];
    const w = TILE_BOX.w * unit;
    const h = TILE_BOX.h * unit;
    return renderToStaticMarkup(
      createElement(
        "svg",
        {
          xmlns: "http://www.w3.org/2000/svg",
          width: w,
          height: h,
          viewBox: `${-w / 2} ${-h / 2} ${w} ${h}`,
        },
        createElement(TileDefs, { unit }),
        createElement(DominoTile, { unit, left, right }),
      ),
    );
  }

  /** a commentary drops its compositor when a choice changes, maybe while a bitmap is made */
  let disposed = false;
  const keep = (bmp: ImageBitmap) => {
    if (disposed) bmp.close();
    return !disposed;
  };

  async function prepare(spec: FrameSpec) {
    if (disposed) return;
    if (!logo) {
      const bmp = await rasterise(logoMarkup(LOGO_PX), LOGO_PX * LOGO_ASPECT, LOGO_PX);
      if (!keep(bmp)) return;
      logo = bmp;
    }
    if (!backdrop) {
      const bmp = await makeBackdrop();
      if (!keep(bmp)) return;
      backdrop = bmp;
    }
    const key = baseKey(spec.base);
    if (!bases.has(key)) {
      const bmp = await rasterise(baseSvg(spec.base), tableRect.w, tableRect.h);
      if (!keep(bmp)) return;
      bases.set(key, bmp);
      while (bases.size > cacheSize) {
        const [oldKey, old] = bases.entries().next().value!;
        old.close();
        bases.delete(oldKey);
      }
    } else {
      // most recently used last
      const bmp = bases.get(key)!;
      bases.delete(key);
      bases.set(key, bmp);
    }
    const fl = spec.flight;
    if (fl && !tiles.has(fl.index)) {
      const bmp = await rasterise(tileSvg(fl.index), TILE_BOX.w * unit, TILE_BOX.h * unit);
      if (!keep(bmp)) return;
      tiles.set(fl.index, bmp);
    }
  }

  function ready(spec: FrameSpec): boolean {
    if (!logo || !backdrop || !bases.has(baseKey(spec.base))) return false;
    return !spec.flight || tiles.has(spec.flight.index);
  }

  function flightPoses(spec: FrameSpec): { from: FlightPose; to: FlightPose } | null {
    const fl = spec.flight;
    const after = snaps[spec.base.position];
    if (!fl || !after) return null;
    const line = cachedLayoutLine(after.placed, layout);
    const target = line.tiles.find((x) => x.index === fl.index);
    if (!target) return null;
    const start = geo.handTransform(fl.seat, fl.slot, fl.count);
    return {
      from: { ...start, scale: 1 },
      to: {
        x: geo.ox + target.cx * unit,
        y: geo.oy + target.cy * unit,
        angle: target.angle,
        scale: target.scale,
      },
    };
  }

  function drawTable(ctx: Ctx2D, spec: FrameSpec) {
    const key = baseKey(spec.base);
    const bmp = bases.get(key);
    if (bmp) {
      // most recently used last, so a prefetch does not push out what is on screen
      bases.delete(key);
      bases.set(key, bmp);
      ctx.drawImage(bmp, tableRect.x, tableRect.y, tableRect.w, tableRect.h);
    }
    const fl = spec.flight;
    const tile = fl && tiles.get(fl.index);
    const poses = flightPoses(spec);
    if (fl && tile && poses) {
      const p = flightPose(poses.from, poses.to, fl.progress);
      ctx.save();
      ctx.translate(tableRect.x + p.x, tableRect.y + p.y);
      ctx.rotate((p.angle * Math.PI) / 180);
      ctx.scale(p.scale, p.scale);
      const w = TILE_BOX.w * unit;
      const h = TILE_BOX.h * unit;
      ctx.drawImage(tile, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  const name = (seat: number) => playerName(game, seat, t);
  const pairName = (pair: number) => t("game.pair", { a: name(pair), b: name(pair + 2) });

  function dot(ctx: Ctx2D, x: number, y: number, r: number, color: string) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = theme.text;
    ctx.stroke();
  }

  function drawStrip(ctx: Ctx2D, spec: FrameSpec, r: Rect) {
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    let y = r.y + 34;
    // the pairs
    ctx.font = font(600, 32);
    for (const pair of [0, 1]) {
      dot(ctx, r.x + 12, y - 11, 11, PAIR_COLORS[pair]);
      ctx.fillStyle = theme.text;
      ctx.fillText(pairName(pair), r.x + 36, y, r.w - 36);
      y += 50;
    }
    y += 20;
    ctx.font = font(400, 28);
    ctx.globalAlpha = 0.75;
    const positionText = t("game.replay.position", { position: spec.position, total: n });
    ctx.fillText(positionText, r.x, y);
    if (spec.paused) {
      // the pause mark: a still table is the replay paused, not a frozen video
      const px = r.x + ctx.measureText(positionText).width + 22;
      ctx.fillStyle = theme.text;
      ctx.fillRect(px, y - 22, 8, 24);
      ctx.fillRect(px + 14, y - 22, 8, 24);
    }
    ctx.globalAlpha = 1;
    y += 70;

    const th = spec.thinking;
    if (th) {
      ctx.font = font(600, 32);
      ctx.fillStyle = theme.text;
      for (const line of wrap(ctx, t("game.replay.thinking", { name: name(th.seat) }), r.w)) {
        ctx.fillText(line, r.x, y);
        y += 44;
      }
      // the level letter in its colour (never translated), then its legend
      const cy = y + 6;
      ctx.beginPath();
      ctx.arc(r.x + 24, cy, 24, 0, Math.PI * 2);
      if (th.level === "N") {
        // a faint disc in the theme's text colour, so it shows on every felt
        ctx.globalAlpha = 0.15;
        ctx.fillStyle = theme.text;
      } else ctx.fillStyle = THINKING_COLORS[th.level];
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.font = font(700, 28);
      ctx.textAlign = "center";
      ctx.fillStyle = th.level === "L" ? "#fff" : th.level === "N" ? theme.text : "#1b1b1b";
      ctx.fillText(th.level, r.x + 24, cy + 10);
      ctx.textAlign = "left";
      ctx.font = font(400, 30);
      ctx.fillStyle = theme.text;
      ctx.fillText(t(`thinking.${th.level}`), r.x + 64, cy + 10);
      ctx.textAlign = "right";
      ctx.fillText(
        t("game.replay.secondsLeft", { seconds: fmt.number(Math.ceil(th.left - 1e-6)) }),
        r.x + r.w,
        cy + 10,
      );
      ctx.textAlign = "left";
      y = cy + 44;
      // the bar empties over the pause
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = theme.text;
      ctx.fillRect(r.x, y, r.w, 12);
      ctx.globalAlpha = 1;
      ctx.fillStyle = th.level === "N" ? theme.text : THINKING_COLORS[th.level];
      ctx.fillRect(r.x, y, r.w * th.fraction, 12);
      y += 70;
    }

    if (spec.caption !== undefined) {
      const m = game.moves[spec.caption];
      const level = m?.thinking ?? "N";
      let text = describeMove(game, spec.caption, t);
      if (level !== "N") text += ` · ${t("game.video.thought", { level: t(`thinking.${level}`) })}`;
      ctx.font = font(400, 30);
      dot(ctx, r.x + 10, y - 10, 9, PAIR_COLORS[pairOf(m.seat)]);
      ctx.fillStyle = theme.text;
      for (const line of wrap(ctx, text, r.w - 32)) {
        ctx.fillText(line, r.x + 32, y);
        y += 42;
      }
    }
  }

  function centred(ctx: Ctx2D, text: string, y: number, maxWidth: number, lineHeight: number) {
    for (const line of wrap(ctx, text, maxWidth)) {
      ctx.fillText(line, size.w / 2, y);
      y += lineHeight;
    }
    return y;
  }

  /** What a generated cover writes: the title card's text. */
  function coverInfo(): CoverInfo {
    const details: string[] = [];
    if (!Number.isNaN(Date.parse(game.created_at))) details.push(fmt.date(game.created_at));
    if (plan.from > 0 || plan.to < n)
      details.push(t("game.video.titleRange", { from: plan.from, to: plan.to }));
    return {
      title: game.title,
      pairs: [0, 1].map((pair) => ({ label: pairName(pair), color: PAIR_COLORS[pair] })),
      details,
    };
  }

  function drawCard(ctx: Ctx2D, kind: "title" | "end", opacity: number) {
    if (kind === "title" && a.cover) {
      drawCover(
        ctx,
        size,
        a.cover,
        coverInfo(),
        (c, x, y, h) => drawBrand(c, x, y, h, true),
        opacity,
      );
      return;
    }
    /** every alpha in the card is relative to the card's own fade */
    const alpha = (x: number) => (ctx.globalAlpha = opacity * x);
    alpha(1);
    paintBackdrop(ctx);
    ctx.fillStyle = theme.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const maxW = size.w - 200;
    const portrait = options.orientation === "portrait";
    let y = size.h / 2 - (portrait ? 260 : 200);
    if (kind === "title") {
      // the logo, large, above the title; the whole block is about centred
      const logoH = portrait ? 180 : 200;
      y = portrait ? 600 : 250;
      drawBrand(ctx, size.w / 2, y, logoH, true);
      y += logoH + (portrait ? 190 : 150);
      ctx.font = font(700, 72);
      y = centred(ctx, game.title, y, maxW, 86) + 30;
      ctx.font = font(600, 44);
      for (const pair of [0, 1]) {
        const label = pairName(pair);
        const w = ctx.measureText(label).width;
        dot(ctx, size.w / 2 - w / 2 - 30, y - 15, 14, PAIR_COLORS[pair]);
        ctx.fillStyle = theme.text;
        ctx.fillText(label, size.w / 2, y);
        y += 66;
      }
      y += 20;
      ctx.font = font(400, 32);
      alpha(0.75);
      // a game always has its date; a sample without one simply shows none
      if (!Number.isNaN(Date.parse(game.created_at))) {
        ctx.fillText(fmt.date(game.created_at), size.w / 2, y);
      }
      if (plan.from > 0 || plan.to < n) {
        y += 50;
        ctx.fillText(t("game.video.titleRange", { from: plan.from, to: plan.to }), size.w / 2, y);
      }
      alpha(1);
    } else {
      const result = game.state?.result;
      if (plan.to === n && result) {
        const r = resultText(result, game.players, t);
        ctx.font = font(700, 72);
        y = centred(ctx, r.title, y, maxW, 86) + 20;
        ctx.font = font(400, 40);
        y = centred(ctx, r.summary, y, maxW, 54) + 40;
        ctx.font = font(600, 36);
        for (const p of r.pairs) {
          alpha(p.winner ? 1 : 0.75);
          const w = ctx.measureText(p.label).width;
          dot(ctx, size.w / 2 - w / 2 - 28, y - 13, 12, PAIR_COLORS[p.pair]);
          ctx.fillStyle = theme.text;
          ctx.fillText(p.label, size.w / 2, y);
          y += 54;
        }
        alpha(1);
        ctx.font = font(400, 32);
        ctx.fillText(r.total, size.w / 2, y + 10);
      } else {
        ctx.font = font(700, 60);
        centred(ctx, t("game.video.positionAfter", { position: plan.to }), size.h / 2, maxW, 72);
      }
      // the logo signs the video
      const logoH = portrait ? 130 : 110;
      drawBrand(ctx, size.w / 2, size.h - logoH - (portrait ? 210 : 100), logoH, true);
      ctx.textAlign = "center";
      ctx.fillStyle = theme.text;
      ctx.font = font(400, portrait ? 34 : 30);
      alpha(0.75);
      ctx.fillText(t("brand.tagline"), size.w / 2, size.h - (portrait ? 150 : 50));
      alpha(1);
    }
    ctx.textAlign = "left";
  }

  function paintBackdrop(ctx: Ctx2D) {
    if (backdrop) ctx.drawImage(backdrop, 0, 0, size.w, size.h);
    else {
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, size.w, size.h);
    }
  }

  function draw(ctx: Ctx2D, spec: FrameSpec) {
    ctx.globalAlpha = 1;
    if (spec.card && spec.card.opacity >= 1) {
      drawCard(ctx, spec.card.kind, 1);
      ctx.globalAlpha = 1;
      return;
    }
    paintBackdrop(ctx);
    drawBrand(ctx, brandSpot.x, brandSpot.y, brandSpot.h, "centred" in brandSpot);
    drawTable(ctx, spec);
    drawStrip(ctx, spec, strip);
    if (spec.card && spec.card.opacity > 0) {
      drawCard(ctx, spec.card.kind, spec.card.opacity);
      ctx.globalAlpha = 1;
    }
  }

  function dispose() {
    disposed = true;
    for (const b of bases.values()) b.close();
    for (const b of tiles.values()) b.close();
    bases.clear();
    tiles.clear();
    logo?.close();
    backdrop?.close();
    logo = backdrop = null;
  }

  const drawTitle = (ctx: Ctx2D, opacity: number) => {
    drawCard(ctx, "title", opacity);
    ctx.globalAlpha = 1;
  };

  return { size, prepare, ready, draw, drawTitle, dispose };
}
