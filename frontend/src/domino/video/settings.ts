/** The video choices (F4) with their defaults; stored on the user as `users.video`. */
import type { VideoSettings } from "../../api/types";

export const DEFAULT_VIDEO: VideoSettings = {
  orientation: "landscape",
  title_card: true,
  end_card: true,
  captions: false,
  countdown: true,
  pip_shape: "rect",
  pip_size: "m",
  pip_corner: "br",
  camera: true,
  pause_mark: true,
};

const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;
const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

/** The saved settings with the defaults filled in and unknown values replaced. */
export function videoSettings(saved: Partial<VideoSettings> | null | undefined): VideoSettings {
  const s = saved ?? {};
  const d = DEFAULT_VIDEO;
  return {
    orientation: oneOf(s.orientation, ["landscape", "portrait"] as const, d.orientation),
    title_card: bool(s.title_card, d.title_card),
    end_card: bool(s.end_card, d.end_card),
    captions: bool(s.captions, d.captions),
    countdown: bool(s.countdown, d.countdown),
    pip_shape: oneOf(s.pip_shape, ["rect", "circle"] as const, d.pip_shape),
    pip_size: oneOf(s.pip_size, ["s", "m", "l"] as const, d.pip_size),
    pip_corner: oneOf(s.pip_corner, ["tl", "tr", "bl", "br"] as const, d.pip_corner),
    camera: bool(s.camera, d.camera),
    pause_mark: bool(s.pause_mark, d.pause_mark),
  };
}
