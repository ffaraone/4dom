import type { Game, GameSummary, LayoutSettings, Rules, Thinking, Tile, User } from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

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
    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((d: { msg?: string }) => d.msg ?? JSON.stringify(d)).join("; ")
          : res.statusText;
    throw new ApiError(res.status, message);
  }
  return body as T;
}

const json = (body: unknown) => JSON.stringify(body);

export const api = {
  auth: {
    providers: () => request<{ providers: string[] }>("/auth/providers"),
    me: () => request<User>("/auth/me"),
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
      move: { tile?: Tile | null; end?: 0 | 1 | null; seat?: number; thinking?: Thinking },
    ) => request<Game>(`/games/${id}/moves`, { method: "POST", body: json(move) }),
    updateMove: (id: string, index: number, data: { thinking: Thinking }) =>
      request<Game>(`/games/${id}/moves/${index}`, { method: "PATCH", body: json(data) }),
    undo: (id: string) => request<Game>(`/games/${id}/moves/last`, { method: "DELETE" }),
    reset: (id: string) => request<Game>(`/games/${id}/moves/reset`, { method: "POST" }),
  },
};
