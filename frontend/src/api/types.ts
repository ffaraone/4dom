export type Tile = [number, number];

export type Role = "admin" | "user";

/**
 * How long the player thought before the move: none, short, mid, large. The letters are
 * symbols, the same in every language; their meaning is translated (`thinking.<letter>`).
 */
export type Thinking = "N" | "S" | "M" | "L";
export const THINKING_LEVELS: Thinking[] = ["N", "S", "M", "L"];

/** UI languages (BCP 47). Mirrors `SUPPORTED_LANGUAGES` in backend/app/core/i18n.py. */
export type Language = "en" | "es-ES";

export interface User {
  id: string;
  email: string;
  username: string | null;
  name: string;
  role: Role;
  is_active: boolean;
  is_owner: boolean;
  /** import and export of games, switched on by an admin (admins always have them) */
  can_import_export: boolean;
  created_at: string;
  has_password: boolean;
  /** null: not chosen yet, the UI follows the browser */
  language: Language | null;
  /** null: the default replay settings (see domino/playback.ts) */
  replay: ReplaySettings | null;
  /** null: the default video settings (see domino/video/settings.ts) */
  video: VideoSettings | null;
  /** the profile (F8.12) */
  bio: string | null;
  avatar_url: string | null;
  /** where they play (F8.21): free text, and an ISO 3166-1 alpha-2 code */
  city: string | null;
  country: string | null;
}

/** Exporting games to files and importing them: switched on by an admin, or an admin. */
export const mayImportExport = (user: User | null | undefined) =>
  !!user && (user.role === "admin" || user.can_import_export);

/** An account as admins see it (`/admin/users`): with the last login, which nobody else sees. */
export interface AdminUser extends User {
  last_login_at: string | null;
  last_login_ip: string | null;
  /** from a local GeoIP database (DB-IP Lite): ISO 3166-1 alpha-2, region and city */
  last_login_country: string | null;
  last_login_region: string | null;
  last_login_city: string | null;
}

/** The longest bio, in characters (`BIO_MAX` in backend/app/schemas/user.py). */
export const BIO_MAX = 500;
/** The longest city name (`CITY_MAX` in backend/app/schemas/user.py). */
export const CITY_MAX = 100;
/** The longest game description (`DESCRIPTION_MAX` in backend/app/schemas/game.py). */
export const DESCRIPTION_MAX = 10_000;

/** Replay playback speeds (F3.2). Mirrors `ReplaySettings.speed` in backend/app/schemas/user.py. */
export const SPEEDS = [0.5, 1, 1.5, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/** How a replay is paced (F3.3); stored on the user. */
export interface ReplaySettings {
  /** pause before a move at 1x, in seconds, per thinking level (0-30) */
  durations: Record<Thinking, number>;
  /** every move waits durations.N */
  uniform: boolean;
  /** seconds a tile takes to reach its place, or a pass is shown, at 1x (0.2-3) */
  move_time: number;
  speed: Speed;
}

/** Video frame orientation (F4.3): 1920×1080 or 1080×1920. */
export type Orientation = "landscape" | "portrait";

/**
 * The last choices made for a video (F4); stored on the user. Mirrors `VideoSettings` in
 * backend/app/schemas/user.py.
 */
export interface VideoSettings {
  orientation: Orientation;
  title_card: boolean;
  end_card: boolean;
  captions: boolean;
  /** the thinking countdown in the info strip */
  countdown: boolean;
  /** the camera picture in a commentary (F4.9) */
  pip_shape: "rect" | "circle";
  pip_size: "s" | "m" | "l";
  pip_corner: "tl" | "tr" | "bl" | "br";
  /** false: microphone only */
  camera: boolean;
  /** a commentary shows a pause mark while the replay is paused */
  pause_mark: boolean;
}

export type PipShape = VideoSettings["pip_shape"];
export type PipSize = VideoSettings["pip_size"];
export type PipCorner = VideoSettings["pip_corner"];

export type VideoKind = "export" | "commentary";

/**
 * What a video's first 3 seconds show (F4.15, F4.16), also its poster. Mirrors `VideoCover`
 * in backend/app/models/video.py.
 */
export type VideoCoverKind = "none" | "generated" | "upload";

/** A video saved to a game (F4.13). Mirrors `VideoOut` in backend/app/schemas/video.py. */
/** Where a request to publish a video stands; `null`: no request (or accepted). */
export type VideoReview = "pending" | "rejected";

export type NotificationKind = "video_accepted" | "video_rejected" | "game_picked" | "video_picked";

/** An in-app notification; `data` holds the params of its sentence. */
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  video_id: string | null;
  /** `game_id`: the picked game (game_picked) */
  data: { title?: string; reason?: string | null; game_id?: string };
  created_at: string;
  read_at: string | null;
}

export interface NotificationList {
  items: AppNotification[];
  unread: number;
}

export interface Video {
  id: string;
  game_id: string;
  owner_id: string;
  kind: VideoKind;
  title: string;
  /** bytes */
  size: number;
  /** seconds, read from the file */
  duration: number;
  width: number;
  height: number;
  has_audio: boolean;
  has_camera: boolean;
  range_from: number;
  range_to: number;
  language: Language;
  cover: VideoCoverKind;
  /** the background photo of a generated cover (a file in assets/covers) */
  cover_background: string | null;
  created_at: string;
  /**
   * the caller's level on its game: `edit` (and `owner`) rename it and change its cover,
   * `view` watches and downloads (specs/access-policy.md)
   */
  access: GameAccess;
  /** the game's owner may ask the admins to publish it */
  can_publish: boolean;
  /** public, and the caller is the game's owner or an admin */
  can_unpublish: boolean;
  /** the game's owner or an admin */
  can_delete: boolean;
  /** its publication request: shown to the game's authors and admins only */
  review: VideoReview | null;
  /** why an admin rejected it */
  review_reason: string | null;
  review_requested_at: string | null;
  /** the game's owner withdraws a pending request */
  can_withdraw: boolean;
  /** an admin accepts or rejects a pending request */
  can_review: boolean;
  audience: Audience;
  published_at: string | null;
  /** a Capicúa Pick: `pick` shows the seal (public items); admins pick and take picks back */
  pick: boolean;
  picked_at: string | null;
  can_pick: boolean;
  can_unpick: boolean;
  has_poster: boolean;
  /** a still for cards (F8.11) */
  poster_url: string | null;
  /** who saved it (its file counts in their quota); its authors are its game's */
  owner: UserCard | null;
  /** its game, when the caller may open it */
  game: GameRef | null;
  rating: ItemRating;
}

/** Who sees a game or a video besides its owner, its shares and admins (F8.7, F8.8). */
export type Audience = "private" | "public";

/** A link to a game the caller may open. */
export interface GameRef {
  id: string;
  title: string;
}

/** What the browser tells the server about a video it uploads. */
export interface VideoMeta {
  kind: VideoKind;
  title: string;
  range_from: number;
  range_to: number;
  has_camera?: boolean;
  language: Language;
  cover?: VideoCoverKind;
  cover_background?: string;
}

/** A game's videos, and the caller's space in bytes. */
export interface VideoList {
  videos: Video[];
  usage: number;
  quota: number;
  max_size: number;
}

export interface PlacedTile {
  index: number;
  seat: number;
  tile: Tile;
  end: 0 | 1;
  inner: number;
  outer: number;
  is_first: boolean;
  is_double: boolean;
  thinking: Thinking;
}

export interface LegalMove {
  tile: Tile;
  end: 0 | 1;
}

export interface GameResult {
  kind: "domino" | "blocked";
  winner_pair: number | null;
  winner_seat: number | null;
  points: number;
  pips_per_seat: number[];
}

export interface GameState {
  status: "setup" | "playing" | "finished";
  first_seat: number;
  current_seat: number | null;
  ends: [number, number] | null;
  hands: Tile[][];
  placed: PlacedTile[];
  passes: { seat: number; thinking?: Thinking }[];
  consecutive_passes: number;
  /** indexes of the moves where the player had a single possible move */
  forced_moves: number[];
  /** the player to move has a single possible move: no thinking time to record */
  forced: boolean;
  legal_moves: LegalMove[];
  result: GameResult | null;
}

export interface Rules {
  blocked_tie: "starter_pair" | "last_player_pair" | "tie";
  enforce_pass: boolean;
  require_full_hands: boolean;
}

export interface LayoutSettings {
  /** the felt's size in units; no longer offered by the UI and dropped by `displayLayout` */
  table?: { w: number; h: number };
  /** indexes of placed tiles before which the arm turns counter-clockwise */
  forced_turns?: number[];
  /** indexes of placed tiles that must NOT turn even if the automatic rule would */
  no_turns?: number[];
  /** no longer used: the line always bends by itself at the edge (dropped by `displayLayout`) */
  auto_turns?: boolean;
  /** move numbers on the tiles (default on) */
  show_numbers?: boolean;
  /** a mark on each placed tile naming who played it (default off) */
  show_players?: boolean;
  /** no longer used: the hands are always drawn (dropped by `displayLayout`) */
  show_hands?: boolean;
  /** face up (true) or face down (false) per seat; missing = all face up */
  visible_hands?: [boolean, boolean, boolean, boolean];
  show_labels?: boolean;
  /** show the S/M/L thinking mark on the tiles */
  show_thinking?: boolean;
  theme?: "green" | "wood" | "blue" | "paper";
}

export interface MoveRecord {
  seat: number;
  tile: Tile | null;
  end: 0 | 1 | null;
  thinking?: Thinking;
}

/** What every user may see of another user: no e-mail, role or status. */
export interface UserCard {
  id: string;
  name: string;
  username: string | null;
  /** the profile photo; null: initials */
  avatar_url: string | null;
}

/** A user in the directory. */
export interface UserSummary extends UserCard {
  bio: string | null;
  city: string | null;
  country: string | null;
  /** ratings of their public games (owned or co-authored) and videos */
  rating: RatingSummary;
}

export interface UserProfile extends UserSummary {
  created_at: string;
  published_games: number;
  published_videos: number;
}

/** What the caller may do with a game: `owner` everything; `edit` all but delete, rename and
 * share; `view` look, replay and export only. */
export type GameAccess = "owner" | "edit" | "view";
export type SharePermission = "view" | "edit";

export interface Share {
  user: UserCard;
  /** `edit` makes them a co-author of the game and its videos */
  permission: SharePermission;
  created_at: string;
}

/** Ratings received (F8.28): the plain average, null when there are none. */
export interface RatingSummary {
  average: number | null;
  count: number;
}

/** A game's or video's ratings (F8.27). Hidden (null, 0) on private content but for its authors. */
export interface ItemRating extends RatingSummary {
  /** the caller's own stars */
  mine: number | null;
  /** the caller may rate it now: it is public and not theirs */
  can_rate: boolean;
}

/** Stars go from 1 to 5 (`MIN_STARS`, `MAX_STARS` in backend/app/models/rating.py). */
export const MAX_STARS = 5;

/** Explore's order: newest first, or best rated (a weighted average). */
export type ExploreSort = "newest" | "rating";

/** `mine`: own games; `shared`: shared with me; `all`: every game (admins). */
export type GameScope = "mine" | "shared" | "all";

export interface Game {
  id: string;
  owner_id: string;
  title: string;
  /** Markdown (F8.23) */
  description: string | null;
  players: string[];
  hands: Tile[][];
  first_seat: number;
  rules: Rules;
  moves: MoveRecord[];
  layout: LayoutSettings;
  created_at: string;
  updated_at: string;
  access: GameAccess;
  /** the owner, or an admin moderating */
  can_delete: boolean;
  /** public, and the caller is the owner or an admin */
  can_unpublish: boolean;
  owner: UserCard | null;
  /** the owner, then the editors (co-authors) */
  authors: UserCard[];
  rating: ItemRating;
  /** the number of users it is shared with; only for its owner */
  shared_count: number;
  audience: Audience;
  /** first published; kept when unpublished */
  published_at: string | null;
  /** a Capicúa Pick: `pick` shows the seal (public items); admins pick and take picks back */
  pick: boolean;
  picked_at: string | null;
  can_pick: boolean;
  can_unpick: boolean;
  /** the game this one was copied from (F8.17), when the caller may open it */
  copied_from: GameRef | null;
  state: GameState | null;
  state_error: string | null;
  /** stable code and params of state_error, translated by the UI */
  state_error_code: string | null;
  state_error_params: Record<string, unknown>;
}

export interface GameSummary {
  id: string;
  title: string;
  /** the description as plain text, cut short */
  excerpt: string | null;
  players: string[];
  first_seat: number;
  move_count: number;
  created_at: string;
  updated_at: string;
  access: GameAccess;
  /** the owner, or an admin moderating */
  can_delete: boolean;
  /** public, and the caller is the owner or an admin */
  can_unpublish: boolean;
  owner: UserCard | null;
  /** the owner, then the editors (co-authors) */
  authors: UserCard[];
  rating: ItemRating;
  /** the number of users it is shared with; only for its owner */
  shared_count: number;
  audience: Audience;
  published_at: string | null;
  /** a Capicúa Pick: `pick` shows the seal (public items); admins pick and take picks back */
  pick: boolean;
  picked_at: string | null;
  can_pick: boolean;
  can_unpick: boolean;
  /** how the hand stands: only on Explore and profiles; null there for an incomplete setup */
  status?: GameState["status"] | null;
  result?: GameResult | null;
}

/** Seat ids, also the catalogue keys of their names (`seats.<key>`, `seatsShort.<key>`). */
export const SEAT_KEYS = ["south", "east", "north", "west"] as const;
export type SeatKey = (typeof SEAT_KEYS)[number];
export const pairOf = (seat: number) => seat % 2;
export const partnerOf = (seat: number) => (seat + 2) % 4;
export const nextSeat = (seat: number) => (seat + 1) % 4;
export const tileKey = (t: Tile) => `${t[0]}-${t[1]}`;
export const sameTile = (a: Tile, b: Tile) => a[0] === b[0] && a[1] === b[1];
export const ALL_TILES: Tile[] = (() => {
  const out: Tile[] = [];
  for (let a = 0; a <= 6; a++) for (let b = 0; b <= a; b++) out.push([a, b]);
  return out;
})();
