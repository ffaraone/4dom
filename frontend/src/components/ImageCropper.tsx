/**
 * Crop a picture the user picked: drag to move it in the frame, slide to zoom. A round square
 * for profile photos (F8.13), a 16:9 or 9:16 rectangle for video covers (F4.15).
 */
import { type PointerEvent, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Slider } from "@/components/base/slider/slider";
import { type Crop, MAX_ZOOM, MIN_ZOOM, dragCrop, sourceRect } from "@/utils/crop";

/** A picked picture: what the cropper draws. */
export interface PickedImage {
  image: HTMLImageElement;
  url: string;
}

export const IMAGE_TYPES = "image/jpeg,image/png,image/webp";

/** Open a picked file as an image; the caller revokes `url` when done. */
export function openImage(file: File): Promise<PickedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable picture"));
    };
    image.src = url;
  });
}

function draw(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  crop: Crop,
  width: number,
  height: number,
) {
  const [x, y, w, h] = sourceRect(image.naturalWidth, image.naturalHeight, crop, width / height);
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(image, x, y, w, h, 0, 0, width, height);
}

/** The cropped part as a JPEG of `width`×`height` pixels. */
export function cropToBlob(
  image: HTMLImageElement,
  crop: Crop,
  width: number,
  height = width,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  draw(canvas, image, crop, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("the picture could not be encoded"))),
      "image/jpeg",
      0.92,
    ),
  );
}

export function ImageCropper({
  picked,
  crop,
  onChange,
  label,
  help,
  aspect = 1,
  view = 192,
  round = false,
}: {
  picked: PickedImage;
  crop: Crop;
  onChange: (crop: Crop) => void;
  /** what the picture is, for screen readers */
  label: string;
  help: string;
  /** the frame's width / height */
  aspect?: number;
  /** the frame's width on screen, in CSS pixels */
  view?: number;
  round?: boolean;
}) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { image } = picked;
  const w = image.naturalWidth;
  const h = image.naturalHeight;
  const viewH = view / aspect;

  useEffect(() => {
    if (canvas.current) draw(canvas.current, image, crop, view * 2, Math.round(viewH * 2));
  }, [image, crop, view, viewH]);

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    onChange(dragCrop(w, h, crop, dx, dy, view, aspect));
  };
  const up = () => {
    drag.current = null;
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <canvas
        ref={canvas}
        aria-label={label}
        role="img"
        className={`cursor-grab touch-none ring-1 ring-secondary active:cursor-grabbing ${
          round ? "rounded-full" : "rounded-lg"
        }`}
        style={{ width: view, height: viewH }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <div className="w-full max-w-60">
        <Slider
          aria-label={t("profile.zoom")}
          minValue={MIN_ZOOM}
          maxValue={MAX_ZOOM}
          step={0.05}
          value={crop.zoom}
          formatOptions={{ style: "percent" }}
          onChange={(v) =>
            onChange(dragCrop(w, h, { ...crop, zoom: v as number }, 0, 0, view, aspect))
          }
        />
      </div>
      <p className="text-xs text-tertiary">{help}</p>
    </div>
  );
}
