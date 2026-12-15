/**
 * A poster for a saved video (F8.11): a still taken from the file in the browser, sent after
 * the video itself. At 1 s a video with a cover (F4.15) shows the cover alone, so the poster
 * is the cover. Best effort: a video without a poster shows an icon on its card.
 */
import { api } from "../../api/client";

/** Posters are at most this wide (the server keeps at most 1280). */
const WIDTH = 1280;

/** The frame at `at` seconds (or the middle of a shorter video), as a JPEG. */
export function posterFromVideo(file: Blob, at = 1): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const done = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
      resolve(blob);
    };
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      video.currentTime = Math.min(at, duration / 2);
    };
    video.onseeked = () => {
      const scale = Math.min(1, WIDTH / (video.videoWidth || WIDTH));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round((video.videoWidth || WIDTH) * scale);
      canvas.height = Math.round((video.videoHeight || WIDTH * 0.5625) * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(done, "image/jpeg", 0.85);
    };
    video.onerror = () => done(null);
    setTimeout(() => done(null), 10_000);
    video.src = url;
  });
}

/** Take a poster from the file just saved as `videoId` and upload it; failures are ignored. */
export async function savePoster(videoId: string, file: Blob): Promise<void> {
  try {
    const poster = await posterFromVideo(file);
    if (poster) await api.videos.uploadPoster(videoId, poster);
  } catch (e) {
    console.warn("the video was saved without a poster", e);
  }
}
