/** Edit your own profile (F8.12): name, bio and photo. The username stays with the admins. */
import { ImagePlus, Trash2, UserPen } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Slider } from "@/components/base/slider/slider";
import { type Crop, MAX_ZOOM, MIN_ZOOM, dragCrop, initialCrop, sourceSquare } from "@/utils/crop";
import { api } from "../api/client";
import { BIO_MAX, CITY_MAX, type User } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { UiError } from "../i18n/errors";
import { AppModal } from "./AppModal";
import { CountrySelect } from "./CountrySelect";
import { UserAvatar } from "./UserAvatar";

/** The side of the photo sent to the server, which makes its own 512 px copy. */
const UPLOAD_SIDE = 512;
/** The side of the crop view on screen, in CSS pixels. */
const VIEW = 192;
const ACCEPT = "image/jpeg,image/png,image/webp";

/** A picked picture: what the cropper draws. */
interface Picked {
  image: HTMLImageElement;
  url: string;
}

function draw(canvas: HTMLCanvasElement, image: HTMLImageElement, crop: Crop, side: number) {
  const [x, y, s] = sourceSquare(image.naturalWidth, image.naturalHeight, crop);
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext("2d");
  ctx?.drawImage(image, x, y, s, s, 0, 0, side, side);
}

function cropToBlob(image: HTMLImageElement, crop: Crop): Promise<Blob> {
  const canvas = document.createElement("canvas");
  draw(canvas, image, crop, UPLOAD_SIDE);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("the photo could not be encoded"))),
      "image/jpeg",
      0.92,
    ),
  );
}

/** Drag to move the picture in the square, slide to zoom. */
function Cropper({
  picked,
  crop,
  onChange,
}: {
  picked: Picked;
  crop: Crop;
  onChange: (crop: Crop) => void;
}) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { image } = picked;
  const w = image.naturalWidth;
  const h = image.naturalHeight;

  useEffect(() => {
    if (canvas.current) draw(canvas.current, image, crop, VIEW * 2);
  }, [image, crop]);

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    onChange(dragCrop(w, h, crop, dx, dy, VIEW));
  };
  const up = () => {
    drag.current = null;
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <canvas
        ref={canvas}
        aria-label={t("profile.cropLabel")}
        role="img"
        className="cursor-grab touch-none rounded-full ring-1 ring-secondary active:cursor-grabbing"
        style={{ width: VIEW, height: VIEW }}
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
          onChange={(v) => onChange(dragCrop(w, h, { ...crop, zoom: v as number }, 0, 0, VIEW))}
        />
      </div>
      <p className="text-xs text-tertiary">{t("profile.cropHelp")}</p>
    </div>
  );
}

export function EditProfileDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { user, updated } = useAuth();
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState<string | null>(null);
  /** a new picture to crop and upload */
  const [picked, setPicked] = useState<Picked | null>(null);
  const [crop, setCrop] = useState<Crop>({ cx: 0, cy: 0, zoom: 1 });
  /** take the current photo away */
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen || !user) return;
    setName(user.name);
    setBio(user.bio ?? "");
    setCity(user.city ?? "");
    setCountry(user.country);
    setPicked(null);
    setRemovePhoto(false);
    setError(null);
  }, [isOpen, user]);

  // the picture's object URL lives as long as it is picked
  useEffect(
    () => () => {
      if (picked) URL.revokeObjectURL(picked.url);
    },
    [picked],
  );

  if (!user) return null;

  const pick = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      setPicked({ image, url });
      setCrop(initialCrop(image.naturalWidth, image.naturalHeight));
      setRemovePhoto(false);
      setError(null);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setError(new UiError("avatar.unreadable"));
    };
    image.src = url;
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      let next: User = user;
      if (picked) next = await api.auth.uploadAvatar(await cropToBlob(picked.image, crop));
      else if (removePhoto && user.avatar_url) next = await api.auth.deleteAvatar();
      next = await api.auth.updateMe({
        name: name.trim(),
        bio: bio.trim() || null,
        city: city.trim() || null,
        country,
      });
      updated(next);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const shown = { name: name || user.name, avatar_url: removePhoto ? null : user.avatar_url };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      icon={UserPen}
      title={t("profile.editTitle")}
      description={t("profile.editDescription")}
      submitLabel={t("common.save")}
      onSubmit={save}
      busy={busy}
      submitDisabled={!name.trim()}
      error={error}
    >
      <div className="flex flex-col gap-3">
        <span className="text-sm font-medium text-secondary">{t("profile.photo")}</span>
        {picked ? (
          <Cropper picked={picked} crop={crop} onChange={setCrop} />
        ) : (
          <div className="flex items-center gap-4">
            <UserAvatar user={shown} size="2xl" />
            <p className="text-xs text-tertiary">{t("profile.photoHelp")}</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            color="secondary"
            iconLeading={ImagePlus}
            onPress={() => fileInput.current?.click()}
          >
            {user.avatar_url || picked ? t("profile.changePhoto") : t("profile.addPhoto")}
          </Button>
          {(picked || (user.avatar_url && !removePhoto)) && (
            <Button
              size="sm"
              color="tertiary"
              iconLeading={Trash2}
              onPress={() => {
                setPicked(null);
                setRemovePhoto(true);
              }}
            >
              {picked && !user.avatar_url ? t("common.cancel") : t("profile.removePhoto")}
            </Button>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <Input label={t("profile.name")} value={name} onChange={setName} maxLength={200} isRequired />
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-secondary">{t("profile.bio")}</span>
        <textarea
          className="min-h-24 w-full rounded-lg bg-primary px-3 py-2 text-md text-primary shadow-xs ring-1 ring-primary outline-hidden ring-inset placeholder:text-placeholder focus:ring-2 focus:ring-brand"
          value={bio}
          maxLength={BIO_MAX}
          placeholder={t("profile.bioPlaceholder")}
          onChange={(e) => setBio(e.target.value)}
        />
        <span className="text-xs text-tertiary">
          {t("profile.bioCount", { count: bio.length, max: BIO_MAX })}
        </span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t("profile.city")}
          value={city}
          onChange={setCity}
          maxLength={CITY_MAX}
          placeholder={t("profile.cityPlaceholder")}
        />
        <CountrySelect
          label={t("profile.country")}
          value={country}
          onChange={setCountry}
          placeholder={t("profile.countryPlaceholder")}
        />
      </div>
      <p className="-mt-2 text-xs text-tertiary">{t("profile.placeHelp")}</p>
    </AppModal>
  );
}
