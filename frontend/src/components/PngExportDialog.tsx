/** Downloading the table as a PNG of a chosen size, keeping its proportions. */
import { FileImage } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/base/input/input";
import { downloadPng, heightFor, svgSize, widthFor } from "../domino/export";
import { AppModal } from "./AppModal";

/** the default PNG is this many times the picture's own size */
const DEFAULT_SCALE = 3;
/** canvases larger than this are refused by some browsers */
export const MAX_PNG_SIDE = 8000;
const MIN_PNG_SIDE = 100;

export function PngExportDialog({
  isOpen,
  onClose,
  svg,
  filename,
}: {
  isOpen: boolean;
  onClose: () => void;
  /** the table on screen, read when the dialog opens and when it downloads */
  svg: () => SVGSVGElement | null;
  filename: string;
}) {
  const { t } = useTranslation();
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!isOpen) return;
    const el = svg();
    if (!el) return;
    const s = svgSize(el);
    const w = Math.min(MAX_PNG_SIDE, Math.round(s.w * DEFAULT_SCALE));
    setSize(s);
    setWidth(String(w));
    setHeight(String(heightFor(s, w)));
    setError(null);
    // read once per opening
  }, [isOpen]);

  const w = Number(width);
  const h = Number(height);
  const valid =
    Number.isInteger(w) &&
    Number.isInteger(h) &&
    Math.min(w, h) >= MIN_PNG_SIDE &&
    Math.max(w, h) <= MAX_PNG_SIDE;

  const download = async () => {
    const el = svg();
    if (!el || !valid) return;
    setBusy(true);
    try {
      await downloadPng(el, filename, w);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("game.display.pngTitle")}
      description={t("game.display.pngDescription")}
      icon={FileImage}
      submitLabel={t("game.display.pngDownload")}
      submitDisabled={!valid}
      onSubmit={download}
      busy={busy}
      error={error}
    >
      <div className="grid grid-cols-2 gap-3">
        <Input
          type="number"
          label={t("game.display.pngWidth")}
          value={width}
          inputMode="numeric"
          onChange={(v) => {
            setWidth(v);
            const n = Number(v);
            if (n > 0) setHeight(String(heightFor(size, n)));
          }}
          isInvalid={!valid}
          autoFocus
        />
        <Input
          type="number"
          label={t("game.display.pngHeight")}
          value={height}
          inputMode="numeric"
          onChange={(v) => {
            setHeight(v);
            const n = Number(v);
            if (n > 0) setWidth(String(widthFor(size, n)));
          }}
          isInvalid={!valid}
        />
      </div>
      <p className="text-xs text-tertiary">
        {t("game.display.pngLimits", { min: MIN_PNG_SIDE, max: MAX_PNG_SIDE })}
      </p>
    </AppModal>
  );
}
