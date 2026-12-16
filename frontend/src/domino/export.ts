/** Export the rendered table as a standalone SVG or a high resolution PNG. */

export function serializeSvg(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
  clone.removeAttribute("style");
  const bg = svg.style.background;
  if (bg) {
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("width", "100%");
    rect.setAttribute("height", "100%");
    rect.setAttribute("fill", bg);
    clone.insertBefore(rect, clone.firstChild);
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSvg(svg: SVGSVGElement, filename: string) {
  download(new Blob([serializeSvg(svg)], { type: "image/svg+xml;charset=utf-8" }), filename);
}

/** An SVG document drawn at `width` × `height` pixels, ready for a canvas. */
export async function rasterise(xml: string, width: number, height: number): Promise<ImageBitmap> {
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image(width, height);
    img.src = url;
    await img.decode().catch(() => {
      throw new Error("could not rasterise the SVG");
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas context");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await createImageBitmap(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture's own size (its viewBox), in pixels. */
export function svgSize(svg: SVGSVGElement): { w: number; h: number } {
  return {
    w: svg.viewBox.baseVal.width || svg.clientWidth,
    h: svg.viewBox.baseVal.height || svg.clientHeight,
  };
}

/** The height that keeps the proportions of a `size` picture `width` pixels wide. */
export const heightFor = (size: { w: number; h: number }, width: number) =>
  Math.max(1, Math.round((width * size.h) / size.w));
/** The width that keeps the proportions of a `size` picture `height` pixels high. */
export const widthFor = (size: { w: number; h: number }, height: number) =>
  Math.max(1, Math.round((height * size.w) / size.h));

/** A PNG `width` pixels wide; the height keeps the picture's proportions. */
export async function downloadPng(
  svg: SVGSVGElement,
  filename: string,
  width: number,
): Promise<void> {
  const size = svgSize(svg);
  const bitmap = await rasterise(serializeSvg(svg), width, heightFor(size, width));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas context");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("could not encode the PNG");
  download(blob, filename);
}
