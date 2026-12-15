/** Edit your own profile (F8.12): name, bio and photo. The username stays with the admins. */
import { ImagePlus, Trash2, UserPen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { type Crop, initialCrop } from "@/utils/crop";
import { api } from "../api/client";
import { BIO_MAX, CITY_MAX, type User } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { UiError } from "../i18n/errors";
import { AppModal } from "./AppModal";
import { CountrySelect } from "./CountrySelect";
import { IMAGE_TYPES, ImageCropper, type PickedImage, cropToBlob, openImage } from "./ImageCropper";
import { UserAvatar } from "./UserAvatar";

/** The side of the photo sent to the server, which makes its own 512 px copy. */
const UPLOAD_SIDE = 512;

export function EditProfileDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { user, updated } = useAuth();
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState<string | null>(null);
  /** a new picture to crop and upload */
  const [picked, setPicked] = useState<PickedImage | null>(null);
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
    openImage(file).then(
      (next) => {
        setPicked(next);
        setCrop(initialCrop(next.image.naturalWidth, next.image.naturalHeight));
        setRemovePhoto(false);
        setError(null);
      },
      () => setError(new UiError("avatar.unreadable")),
    );
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      let next: User = user;
      if (picked)
        next = await api.auth.uploadAvatar(await cropToBlob(picked.image, crop, UPLOAD_SIDE));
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
          <ImageCropper
            picked={picked}
            crop={crop}
            onChange={setCrop}
            label={t("profile.cropLabel")}
            help={t("profile.cropHelp")}
            round
          />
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
          accept={IMAGE_TYPES}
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
