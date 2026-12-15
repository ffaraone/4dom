/**
 * A crop of a picture: a square for profile photos (F8.13), a 16:9 or 9:16 rectangle for video
 * covers (F4.15). Pure geometry: the component draws, this decides what part of the picture
 * is in the frame. `aspect` is the frame's width / height (1 for a square).
 */

export interface Crop {
  /** the centre of the frame, in picture pixels */
  cx: number;
  cy: number;
  /** 1: the largest frame that fits the picture; 2: half of it… */
  zoom: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** The whole picture's largest frame, centred. */
export function initialCrop(width: number, height: number): Crop {
  return { cx: width / 2, cy: height / 2, zoom: 1 };
}

/** The frame's `[width, height]`, in picture pixels. */
export function cropSize(
  width: number,
  height: number,
  zoom: number,
  aspect = 1,
): [number, number] {
  const z = clampZoom(zoom);
  const [w, h] = width / height > aspect ? [height * aspect, height] : [width, width / aspect];
  return [w / z, h / z];
}

/** The side of the square, in picture pixels. */
export function squareSide(width: number, height: number, zoom: number): number {
  return cropSize(width, height, zoom)[0];
}

/** The crop moved back inside the picture, with the zoom in range. */
export function clampCrop(width: number, height: number, crop: Crop, aspect = 1): Crop {
  const zoom = clampZoom(crop.zoom);
  const [w, h] = cropSize(width, height, zoom, aspect);
  const clamp = (v: number, half: number, size: number) => Math.min(size - half, Math.max(half, v));
  return { cx: clamp(crop.cx, w / 2, width), cy: clamp(crop.cy, h / 2, height), zoom };
}

/** The rectangle to copy from the picture: `[x, y, width, height]`. */
export function sourceRect(
  width: number,
  height: number,
  crop: Crop,
  aspect = 1,
): [number, number, number, number] {
  const c = clampCrop(width, height, crop, aspect);
  const [w, h] = cropSize(width, height, c.zoom, aspect);
  return [c.cx - w / 2, c.cy - h / 2, w, h];
}

/** The square to copy from the picture: `[x, y, side]`. */
export function sourceSquare(width: number, height: number, crop: Crop): [number, number, number] {
  const [x, y, side] = sourceRect(width, height, crop);
  return [x, y, side];
}

/**
 * The crop after dragging the picture by `(dx, dy)` screen pixels in a view `view` pixels
 * wide: the picture follows the pointer, so the centre moves the other way.
 */
export function dragCrop(
  width: number,
  height: number,
  crop: Crop,
  dx: number,
  dy: number,
  view: number,
  aspect = 1,
): Crop {
  const scale = cropSize(width, height, crop.zoom, aspect)[0] / view;
  return clampCrop(
    width,
    height,
    { ...crop, cx: crop.cx - dx * scale, cy: crop.cy - dy * scale },
    aspect,
  );
}
