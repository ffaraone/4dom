/**
 * A square crop of a picture, for profile photos (F8.13). Pure geometry: the component draws,
 * this decides what part of the picture is in the square.
 */

export interface Crop {
  /** the centre of the square, in picture pixels */
  cx: number;
  cy: number;
  /** 1: the square is as large as the picture's short side; 2: half of it… */
  zoom: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

/** The whole short side, centred. */
export function initialCrop(width: number, height: number): Crop {
  return { cx: width / 2, cy: height / 2, zoom: 1 };
}

/** The side of the square, in picture pixels. */
export function squareSide(width: number, height: number, zoom: number): number {
  return Math.min(width, height) / Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** The crop moved back inside the picture, with the zoom in range. */
export function clampCrop(width: number, height: number, crop: Crop): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, crop.zoom));
  const half = squareSide(width, height, zoom) / 2;
  const clamp = (v: number, size: number) => Math.min(size - half, Math.max(half, v));
  return { cx: clamp(crop.cx, width), cy: clamp(crop.cy, height), zoom };
}

/** The square to copy from the picture: `[x, y, side]`. */
export function sourceSquare(width: number, height: number, crop: Crop): [number, number, number] {
  const c = clampCrop(width, height, crop);
  const side = squareSide(width, height, c.zoom);
  return [c.cx - side / 2, c.cy - side / 2, side];
}

/**
 * The crop after dragging the picture by `(dx, dy)` screen pixels in a square view `view`
 * pixels wide: the picture follows the pointer, so the centre moves the other way.
 */
export function dragCrop(
  width: number,
  height: number,
  crop: Crop,
  dx: number,
  dy: number,
  view: number,
): Crop {
  const scale = squareSide(width, height, crop.zoom) / view;
  return clampCrop(width, height, { ...crop, cx: crop.cx - dx * scale, cy: crop.cy - dy * scale });
}
