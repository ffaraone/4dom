import type {
  Game,
  GameSummary,
  Language,
  LayoutSettings,
  ReplaySettings,
  VideoSettings,
  Rules,
  Thinking,
  Tile,
  User,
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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = body?.detail;
    if (isCoded(detail))
      throw new ApiError(res.status, detail.message, detail.code, detail.params ?? {});
    if (Array.isArray(detail)) {
      const items = detail as { msg?: string; loc?: (string | number)[] }[];
      const fields = [...new Set(items.map((d) => String(d.loc?.at(-1) ?? "")).filter(Boolean))];
      const message = items.map((d) => d.msg ?? JSON.stringify(d)).join("; ");
      throw new ApiError(res.status, message, "validation", { fields });
    }
    throw new ApiError(res.status, typeof detail === "string" ? detail : res.statusText);
  }
  return body as T;
}

const json = (body: unknown) => JSON.stringify(body);

export const api = {
  auth: {
    providers: () => request<{ providers: string[] }>("/auth/providers"),
    me: () => request<User>("/auth/me"),
    updateMe: (data: {
      language?: Language | null;
      replay?: ReplaySettings | null;
      video?: VideoSettings | null;
    }) => request<User>("/auth/me", { method: "PATCH", body: json(data) }),
    login: (identifier: string, password: string) =>
      request<User>("/auth/login", { method: "POST", body: json({ identifier, password }) }),
    logout: () => request<void>("/auth/logout", { method: "POST" }),
  },
  admin: {
    users: () => request<User[]>("/admin/users"),
    createUser: (data: {
      email: string;
      username?: string;
      name: string;
      role: string;
      password?: string;
    }) => request<User>("/admin/users", { method: "POST", body: json(data) }),
    updateUser: (
      id: string,
      data: Partial<Pick<User, "name" | "role" | "is_active" | "username">> & {
        password?: string;
      },
    ) => request<User>(`/admin/users/${id}`, { method: "PATCH", body: json(data) }),
    deleteUser: (id: string) => request<void>(`/admin/users/${id}`, { method: "DELETE" }),
  },
  games: {
    list: () => request<GameSummary[]>("/games"),
    create: (data: { title: string; players?: string[]; hands?: Tile[][]; first_seat?: number }) =>
      request<Game>("/games", { method: "POST", body: json(data) }),
    get: (id: string) => request<Game>(`/games/${id}`),
    update: (
      id: string,
      data: Partial<{
        title: string;
        players: string[];
        hands: Tile[][];
        first_seat: number;
        rules: Rules;
        layout: LayoutSettings;
      }>,
    ) => request<Game>(`/games/${id}`, { method: "PATCH", body: json(data) }),
    remove: (id: string) => request<void>(`/games/${id}`, { method: "DELETE" }),
    play: (
      id: string,
      move: {
        tile?: Tile | null;
        end?: 0 | 1 | null;
        seat?: number;
        thinking?: Thinking;
        /** then pass for every following player who holds no tile that fits */
        auto_pass?: boolean;
      },
    ) => request<Game>(`/games/${id}/moves`, { method: "POST", body: json(move) }),
    updateMove: (id: string, index: number, data: { thinking: Thinking }) =>
      request<Game>(`/games/${id}/moves/${index}`, { method: "PATCH", body: json(data) }),
    /** With `autoPass`, the trailing automatic passes go together with the move before them. */
    undo: (id: string, autoPass = false) =>
      request<Game>(`/games/${id}/moves/last${autoPass ? "?auto_pass=true" : ""}`, {
        method: "DELETE",
      }),
    reset: (id: string) => request<Game>(`/games/${id}/moves/reset`, { method: "POST" }),
  },
};
