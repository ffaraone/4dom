import type {
  Audience,
  ExploreSort,
  Game,
  GameScope,
  GameSummary,
  NotificationList,
  Share,
  SharePermission,
  UserProfile,
  UserSummary,
  Language,
  LayoutSettings,
  ReplaySettings,
  VideoSettings,
  Rules,
  Thinking,
  Tile,
  AdminUser,
  User,
  Video,
  VideoList,
  VideoMeta,
} from "./types";

/**
 * An error response. `code` is stable and translated by the UI (`errors.<code>`), `params`
 * fills the translation, `message` is the server's English text (the fallback).
 * Request validation errors (HTTP 422 from FastAPI) get the code `validation` and the
 * invalid field names in `params.fields`.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: string | null = null,
    public params: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

interface CodedDetail {
  code: string;
  message: string;
  params?: Record<string, unknown>;
}

const isCoded = (d: unknown): d is CodedDetail =>
  typeof d === "object" && d !== null && typeof (d as CodedDetail).code === "string";

/** The error a failed response carries, whatever its shape. */
function toError(status: number, statusText: string, body: unknown): ApiError {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (isCoded(detail))
    return new ApiError(status, detail.message, detail.code, detail.params ?? {});
  if (Array.isArray(detail)) {
    const items = detail as { msg?: string; loc?: (string | number)[] }[];
    const fields = [...new Set(items.map((d) => String(d.loc?.at(-1) ?? "")).filter(Boolean))];
    const message = items.map((d) => d.msg ?? JSON.stringify(d)).join("; ");
    return new ApiError(status, message, "validation", { fields });
  }
  return new ApiError(status, typeof detail === "string" ? detail : statusText);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // a form (a file upload) gets its multipart Content-Type, with the boundary, from the browser
  const type: Record<string, string> =
    init.body instanceof FormData ? {} : { "Content-Type": "application/json" };
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: "include",
    headers: { ...type, ...(init.headers ?? {}) },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw toError(res.status, res.statusText, body);
  return body as T;
}

/**
 * Send an MP4 as the request body, with progress. Uses XMLHttpRequest, because `fetch` cannot
 * report upload progress.
 */
function sendVideo(
  method: "POST" | "PUT",
  url: string,
  file: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Video> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", "video/mp4");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response as Video);
      else reject(toError(xhr.status, xhr.statusText, xhr.response));
    };
    xhr.onerror = () => reject(new ApiError(0, "network error", "network"));
    xhr.onabort = () => reject(new DOMException("upload cancelled", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    if (signal?.aborted) {
      reject(new DOMException("upload cancelled", "AbortError"));
      return;
    }
    xhr.send(file);
  });
}

/** Upload a video: the MP4 is the request body, the metadata the query string. */
function uploadVideo(
  gameId: string,
  meta: VideoMeta,
  file: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Video> {
  return sendVideo(
    "POST",
    `/api/games/${gameId}/videos?${query({ ...meta })}`,
    file,
    onProgress,
    signal,
  );
}

/** Replace a saved video's file with the same video under a new cover (F4.18). */
function replaceVideoFile(
  id: string,
  cover: Pick<VideoMeta, "cover" | "cover_background">,
  file: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Video> {
  return sendVideo(
    "PUT",
    `/api/videos/${id}/file?${query({ ...cover })}`,
    file,
    onProgress,
    signal,
  );
}

const json = (body: unknown) => JSON.stringify(body);

/** A query string from the values that are set. */
function query(values: Record<string, string | number | boolean | undefined>): string {
  const entries = Object.entries(values).filter(([, v]) => v !== undefined);
  return new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
}

export const api = {
  auth: {
    providers: () => request<{ providers: string[] }>("/auth/providers"),
    me: () => request<User>("/auth/me"),
    updateMe: (data: {
      language?: Language | null;
      replay?: ReplaySettings | null;
      video?: VideoSettings | null;
      name?: string;
      bio?: string | null;
      city?: string | null;
      country?: string | null;
    }) => request<User>("/auth/me", { method: "PATCH", body: json(data) }),
    /** A new profile photo (JPEG, PNG or WebP); the server crops and re-encodes it. */
    uploadAvatar: (photo: Blob) => {
      const form = new FormData();
      form.append("file", photo, "avatar.jpg");
      return request<User>("/auth/me/avatar", { method: "PUT", body: form });
    },
    deleteAvatar: () => request<User>("/auth/me/avatar", { method: "DELETE" }),
    login: (identifier: string, password: string) =>
      request<User>("/auth/login", { method: "POST", body: json({ identifier, password }) }),
    logout: () => request<void>("/auth/logout", { method: "POST" }),
  },
  admin: {
    users: () => request<AdminUser[]>("/admin/users"),
    createUser: (data: {
      email: string;
      username?: string;
      name: string;
      role: string;
      password?: string;
    }) => request<AdminUser>("/admin/users", { method: "POST", body: json(data) }),
    updateUser: (
      id: string,
      data: Partial<
        Pick<User, "name" | "role" | "is_active" | "can_import_export" | "username">
      > & {
        password?: string;
      },
    ) => request<AdminUser>(`/admin/users/${id}`, { method: "PATCH", body: json(data) }),
    deleteUser: (id: string) => request<void>(`/admin/users/${id}`, { method: "DELETE" }),
    /** videos waiting for a review, oldest request first */
    reviews: () => request<Video[]>("/admin/reviews"),
    /** accept, or reject with a reason the owner reads */
    review: (id: string, accept: boolean, reason?: string) =>
      request<Video>(`/admin/reviews/${id}`, {
        method: "POST",
        body: json({ accept, reason: reason ?? null }),
      }),
  },
  games: {
    list: (scope: GameScope = "mine") => request<GameSummary[]>(`/games?scope=${scope}`),
    create: (data: { title: string; players?: string[]; hands?: Tile[][]; first_seat?: number }) =>
      request<Game>("/games", { method: "POST", body: json(data) }),
    get: (id: string) => request<Game>(`/games/${id}`),
    update: (
      id: string,
      data: Partial<{
        title: string;
        /** Markdown; owner and editors */
        description: string | null;
        players: string[];
        hands: Tile[][];
        first_seat: number;
        rules: Rules;
        layout: LayoutSettings;
        /** publish or unpublish (the owner) */
        audience: Audience;
      }>,
    ) => request<Game>(`/games/${id}`, { method: "PATCH", body: json(data) }),
    remove: (id: string) => request<void>(`/games/${id}`, { method: "DELETE" }),
    /** Make a public game a Capicúa Pick (admins), or take the pick back. */
    pick: (id: string, on: boolean) =>
      request<Game>(`/games/${id}/pick`, { method: on ? "PUT" : "DELETE" }),
    /** A private copy of a published game, or of one you may edit (F8.17). */
    copy: (id: string) => request<Game>(`/games/${id}/copy`, { method: "POST" }),
    /** The game as a ZIP file (manifest, game data, videos), to download; the owner only. */
    exportUrl: (id: string) => `/api/games/${id}/export`,
    /** A new private game of yours, with its videos, from a file `exportUrl` gave. */
    import: (archive: Blob) =>
      request<Game>("/games/import", {
        method: "POST",
        body: archive,
        headers: { "Content-Type": "application/zip" },
      }),
    /** Rate a public game 1–5 stars (F8.26); `null` removes your rating. */
    rate: (id: string, stars: number | null) =>
      stars === null
        ? request<Game>(`/games/${id}/rating`, { method: "DELETE" })
        : request<Game>(`/games/${id}/rating`, { method: "PUT", body: json({ stars }) }),
    play: (
      id: string,
      move: {
        tile?: Tile | null;
        end?: 0 | 1 | null;
        seat?: number;
        thinking?: Thinking;
        /** then pass for every following player who holds no tile that fits */
        auto_pass?: boolean;
        /** the number of moves the page shows; 409 `games.stale` if someone changed it */
        expected_moves?: number;
      },
    ) => request<Game>(`/games/${id}/moves`, { method: "POST", body: json(move) }),
    updateMove: (id: string, index: number, data: { thinking: Thinking }) =>
      request<Game>(`/games/${id}/moves/${index}`, { method: "PATCH", body: json(data) }),
    /**
     * With `auto.pass` (`auto.play`), the trailing automatic passes (plays of a single possible
     * move) go together with the move before them.
     */
    undo: (id: string, auto: { pass?: boolean; play?: boolean } = {}, expectedMoves?: number) =>
      request<Game>(
        `/games/${id}/moves/last?${query({
          auto_pass: auto.pass || undefined,
          auto_play: auto.play || undefined,
          expected_moves: expectedMoves,
        })}`,
        { method: "DELETE" },
      ),
    reset: (id: string, expectedMoves?: number) =>
      request<Game>(`/games/${id}/moves/reset?${query({ expected_moves: expectedMoves })}`, {
        method: "POST",
      }),
  },
  shares: {
    list: (gameId: string) => request<Share[]>(`/games/${gameId}/shares`),
    /** Share with a user, or change the permission of an existing share (editors are co-authors). */
    put: (gameId: string, userId: string, permission: SharePermission) =>
      request<Share>(`/games/${gameId}/shares/${userId}`, {
        method: "PUT",
        body: json({ permission }),
      }),
    /** The owner removes a share; with the caller's own id, they leave the game. */
    remove: (gameId: string, userId: string) =>
      request<void>(`/games/${gameId}/shares/${userId}`, { method: "DELETE" }),
  },
  /** Published games and videos, newest first (F8.9); `owner` narrows to one user's. */
  explore: {
    /** `owner` also finds the games they co-author */
    /** `picked`: Capicúa Picks only */
    games: (
      q = "",
      owner?: string,
      limit = 24,
      offset = 0,
      sort: ExploreSort = "newest",
      picked = false,
    ) =>
      request<GameSummary[]>(
        `/explore/games?${query({ q: q || undefined, owner, sort, limit, offset, picked: picked || undefined })}`,
      ),
    videos: (
      q = "",
      owner?: string,
      limit = 24,
      offset = 0,
      sort: ExploreSort = "newest",
      picked = false,
    ) =>
      request<Video[]>(
        `/explore/videos?${query({ q: q || undefined, owner, sort, limit, offset, picked: picked || undefined })}`,
      ),
  },
  users: {
    /**
     * Active users by name; `q` matches name or username, ignoring case and accents;
     * `country` keeps one country's.
     */
    search: (q = "", limit = 20, offset = 0, country?: string) =>
      request<UserSummary[]>(`/users?${query({ q: q || undefined, country, limit, offset })}`),
    get: (id: string) => request<UserProfile>(`/users/${id}`),
  },
  notifications: {
    list: () => request<NotificationList>("/notifications"),
    /** mark these (or, with none given, all) as read */
    markRead: (ids?: string[]) =>
      request<NotificationList>("/notifications/read", {
        method: "POST",
        body: json({ ids: ids ?? null }),
      }),
  },
  videos: {
    list: (gameId: string) => request<VideoList>(`/games/${gameId}/videos`),
    upload: uploadVideo,
    replaceFile: replaceVideoFile,
    get: (id: string) => request<Video>(`/videos/${id}`),
    rename: (id: string, title: string) =>
      request<Video>(`/videos/${id}`, { method: "PATCH", body: json({ title }) }),
    /** unpublish at once: the game's owner, or an admin */
    unpublish: (id: string) =>
      request<Video>(`/videos/${id}`, { method: "PATCH", body: json({ audience: "private" }) }),
    /** the game's owner asks the admins to publish it */
    requestPublication: (id: string) =>
      request<Video>(`/videos/${id}/publication`, { method: "POST" }),
    /** the game's owner withdraws a pending request */
    withdrawPublication: (id: string) =>
      request<Video>(`/videos/${id}/publication`, { method: "DELETE" }),
    /** Rate a public video 1–5 stars; `null` removes your rating. */
    rate: (id: string, stars: number | null) =>
      stars === null
        ? request<Video>(`/videos/${id}/rating`, { method: "DELETE" })
        : request<Video>(`/videos/${id}/rating`, { method: "PUT", body: json({ stars }) }),
    /** Make a public video a Capicúa Pick (admins), or take the pick back. */
    pick: (id: string, on: boolean) =>
      request<Video>(`/videos/${id}/pick`, { method: on ? "PUT" : "DELETE" }),
    /** a still of the video for cards (JPEG) */
    uploadPoster: (id: string, poster: Blob) =>
      request<Video>(`/videos/${id}/poster`, {
        method: "PUT",
        body: poster,
        headers: { "Content-Type": poster.type || "image/jpeg" },
      }),
    remove: (id: string) => request<void>(`/videos/${id}`, { method: "DELETE" }),
    /**
     * The file, for `<video src>`; with `download`, the browser saves it. `version` (the
     * file's size) makes a new URL when a new cover replaces the file (F4.18).
     */
    fileUrl: (id: string, download = false, version?: number) => {
      const q = query({ download: download ? 1 : undefined, v: version });
      return `/api/videos/${id}/file${q ? `?${q}` : ""}`;
    },
  },
};
