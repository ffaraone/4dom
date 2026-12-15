/**
 * The video's cover (F4.15–F4.17), in the set up of an export or a commentary: a generated
 * one (with *Another picture*), the author's own picture (cropped to the frame), or none.
 * Shows the cover as the video will. Nothing is uploaded here (F4.11).
 */
import { ImagePlus, Shuffle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/base/buttons/button";
import { type Crop, initialCrop } from "@/utils/crop";
import type { Orientation } from "../api/types";
import {
  type CoverArt,
  type CoverAuthor,
  type CoverChoice,
  closeCoverArt,
  coverAspect,
  loadCoverArt,
  pickBackground,
} from "../domino/video/cover";
import { FRAME } from "../domino/video/plan";
import { UiError, errorMessage } from "../i18n/errors";
import { IMAGE_TYPES, ImageCropper, type PickedImage, cropToBlob, openImage } from "./ImageCropper";

type Kind = CoverChoice["kind"];
const KINDS: Kind[] = ["generated", "upload", "none"];

/**
 * The bitmaps of a cover choice, loaded when it changes. `ready`: the video can start (no
 * cover, or its bitmaps are loaded).
 */
export function useCoverArt(
  choice: CoverChoice,
  author: CoverAuthor | null,
  /** the game's authors, for an uploaded cover */
  authors: readonly CoverAuthor[] = [],
) {
  const [loaded, setLoaded] = useState<{ for: CoverChoice; art: CoverArt | null } | null>(null);
  const name = author?.name ?? "";
  const avatar = author?.avatar_url ?? null;
  // by value: a reloaded game gives a new array of the same people
  const people = JSON.stringify(authors.map((p) => [p.name, p.avatar_url ?? null]));
  useEffect(() => {
    let live = true;
    let art: CoverArt | null = null;
    const list = (JSON.parse(people) as [string, string | null][]).map(([n, a]) => ({
      name: n,
      avatar_url: a,
    }));
    void loadCoverArt(choice, { name, avatar_url: avatar }, list)
      .then((a) => {
        if (live) {
          art = a;
          setLoaded({ for: choice, art: a });
        } else closeCoverArt(a);
      })
      .catch((e) => {
        console.error("video cover", e);
        if (live) setLoaded({ for: choice, art: null });
      });
    return () => {
      live = false;
      closeCoverArt(art);
    };
  }, [choice, name, avatar, people]);
  const current = loaded?.for === choice ? loaded.art : null;
  return { art: current, ready: choice.kind === "none" || current !== null };
}

interface Props {
  choice: CoverChoice;
  onChange: (choice: CoverChoice) => void;
  orientation: Orientation;
  /** draw the cover as the video shows it; called again when `previewKey` changes */
  drawPreview: (canvas: HTMLCanvasElement) => Promise<void>;
  previewKey: unknown;
  /** hide *None* (changing the cover of a saved video) */
  allowNone?: boolean;
}

export function CoverPicker({
  choice,
  onChange,
  orientation,
  drawPreview,
  previewKey,
  allowNone = true,
}: Props) {
  const { t } = useTranslation();
  const preview = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [crop, setCrop] = useState<Crop>({ cx: 0, cy: 0, zoom: 1 });
  const [cropping, setCropping] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // what each kind was last, to come back to it
  const last = useRef<{ generated: string | null; upload: Blob | null }>({
    generated: null,
    upload: null,
  });
  if (choice.kind === "generated") last.current.generated = choice.background;
  if (choice.kind === "upload" && choice.image) last.current.upload = choice.image;

  const aspect = coverAspect(orientation);
  const frame = FRAME[orientation];

  // the picture's object URL lives as long as it is picked
  useEffect(
    () => () => {
      if (picked) URL.revokeObjectURL(picked.url);
    },
    [picked],
  );

  // a new format: the picked picture is cropped again to the new frame
  const lastAspect = useRef(aspect);
  useEffect(() => {
    if (lastAspect.current === aspect) return;
    lastAspect.current = aspect;
    if (!picked || choice.kind !== "upload") return;
    void cropToBlob(picked.image, crop, frame.w, frame.h).then((image) =>
      onChange({ kind: "upload", image }),
    );
  }, [aspect, picked, crop, frame.w, frame.h, choice.kind, onChange]);

  useEffect(() => {
    if (cropping || choice.kind === "none" || !preview.current) return;
    if (choice.kind === "upload" && !choice.image) return;
    let live = true;
    const id = setTimeout(() => {
      if (live && preview.current)
        drawPreview(preview.current).catch((e) => console.error("cover preview", e));
    }, 100);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [choice, cropping, drawPreview, previewKey]);

  const select = (kind: Kind) => {
    setError(null);
    if (kind === choice.kind) return;
    if (kind === "none") onChange({ kind: "none" });
    else if (kind === "generated")
      onChange({ kind: "generated", background: last.current.generated ?? pickBackground() });
    else {
      onChange({ kind: "upload", image: last.current.upload });
      if (!last.current.upload) fileInput.current?.click();
    }
  };

  const pick = (file: File | undefined) => {
    if (!file) return;
    openImage(file).then(
      (next) => {
        setPicked(next);
        setCrop(initialCrop(next.image.naturalWidth, next.image.naturalHeight));
        setCropping(true);
        setError(null);
      },
      () => setError(new UiError("avatar.unreadable")),
    );
  };

  const apply = async () => {
    if (!picked) return;
    try {
      const image = await cropToBlob(picked.image, crop, frame.w, frame.h);
      onChange({ kind: "upload", image });
      setCropping(false);
    } catch (e) {
      setError(e);
    }
  };

  const kinds = allowNone ? KINDS : KINDS.filter((k) => k !== "none");
  const portrait = orientation === "portrait";
  const showPreview = choice.kind === "generated" || (choice.kind === "upload" && !!choice.image);

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold text-secondary">{t("game.video.cover.label")}</span>
      <div className="seg" role="radiogroup" aria-label={t("game.video.cover.label")}>
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={choice.kind === k}
            className={choice.kind === k ? "on" : ""}
            onClick={() => select(k)}
          >
            {t(`game.video.cover.${k}`)}
          </button>
        ))}
      </div>

      {cropping && picked ? (
        <div className="flex flex-col gap-3">
          <ImageCropper
            picked={picked}
            crop={crop}
            onChange={setCrop}
            aspect={aspect}
            view={portrait ? 162 : 320}
            label={t("game.video.cover.cropLabel")}
            help={t("game.video.cover.cropHelp")}
          />
          <div className="flex justify-center gap-2">
            <Button size="sm" color="secondary" onPress={() => void apply()}>
              {t("game.video.cover.use")}
            </Button>
            <Button size="sm" color="tertiary" onPress={() => setCropping(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          {showPreview && (
            <canvas
              ref={preview}
              role="img"
              aria-label={t("game.video.cover.preview")}
              className={
                portrait
                  ? "aspect-[9/16] w-28 shrink-0 rounded-lg ring-1 ring-secondary"
                  : "aspect-video w-full shrink-0 rounded-lg ring-1 ring-secondary sm:w-60"
              }
            />
          )}
          <div className="flex flex-col items-start gap-2">
            {choice.kind === "generated" && (
              <Button
                size="sm"
                color="secondary"
                iconLeading={Shuffle}
                onPress={() =>
                  onChange({ kind: "generated", background: pickBackground(choice.background) })
                }
              >
                {t("game.video.cover.shuffle")}
              </Button>
            )}
            {choice.kind === "upload" && (
              <Button
                size="sm"
                color="secondary"
                iconLeading={ImagePlus}
                onPress={() => fileInput.current?.click()}
              >
                {choice.image ? t("game.video.cover.change") : t("game.video.cover.choose")}
              </Button>
            )}
            <p className="text-xs text-tertiary">{t(`game.video.cover.help.${choice.kind}`)}</p>
            {error !== null && (
              <p className="text-xs text-error-primary" role="alert">
                {errorMessage(error)}
              </p>
            )}
          </div>
        </div>
      )}
      <input
        ref={fileInput}
        type="file"
        accept={IMAGE_TYPES}
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
