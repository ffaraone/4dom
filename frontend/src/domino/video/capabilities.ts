/**
 * What this browser can encode (F4). A plain export needs H.264 at 1920×1080 and 1080×1920
 * through WebCodecs; browsers without it (open-source Chromium builds, old browsers) get a
 * message instead of the button. See the spike results in specs/design/F4-video-export.md.
 */
export const VIDEO_BITRATE = 4_000_000;

export type ExportSupport = { ok: true } | { ok: false; reason: "noWebCodecs" | "noH264" };

let cached: Promise<ExportSupport> | null = null;

export function exportSupport(): Promise<ExportSupport> {
  cached ??= (async (): Promise<ExportSupport> => {
    if (typeof VideoEncoder === "undefined") return { ok: false, reason: "noWebCodecs" };
    try {
      // loaded here, not with the page: Mediabunny is only needed for videos
      const { canEncodeVideo } = await import("mediabunny");
      const [land, portrait] = await Promise.all([
        canEncodeVideo("avc", { width: 1920, height: 1080, bitrate: VIDEO_BITRATE }),
        canEncodeVideo("avc", { width: 1080, height: 1920, bitrate: VIDEO_BITRATE }),
      ]);
      return land && portrait ? { ok: true } : { ok: false, reason: "noH264" };
    } catch {
      return { ok: false, reason: "noH264" };
    }
  })();
  return cached;
}
