export type Tile = [number, number];

export type Role = "admin" | "user";

/** How long the player thought before the move: none, short, mid, large. */
export type Thinking = "N" | "S" | "M" | "L";
export const THINKING_LEVELS: Thinking[] = ["N", "S", "M", "L"];
export const THINKING_LABELS: Record<Thinking, string> = {
  N: "no thinking",
  S: "short",
  M: "mid",
  L: "large",
};

export interface User {
  id: string;
  email: string;
  username: string | null;
  name: string;
  role: Role;
  is_active: boolean;
  is_owner: boolean;
  created_at: string;
  has_password: boolean;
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
  legal_moves: LegalMove[];
  result: GameResult | null;
}

export interface Rules {
  blocked_tie: "starter_pair" | "last_player_pair" | "tie";
  enforce_pass: boolean;
  require_full_hands: boolean;
}

export interface LayoutSettings {
  table?: { w: number; h: number };
  /** indexes of placed tiles before which the arm turns counter-clockwise */
  forced_turns?: number[];
  /** indexes of placed tiles that must NOT turn even if the automatic rule would */
  no_turns?: number[];
  auto_turns?: boolean;
  show_numbers?: boolean;
  show_hands?: boolean;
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

export interface Game {
  id: string;
  owner_id: string;
  title: string;
  players: string[];
  hands: Tile[][];
  first_seat: number;
  rules: Rules;
  moves: MoveRecord[];
  layout: LayoutSettings;
  created_at: string;
  updated_at: string;
  state: GameState | null;
  state_error: string | null;
}

export interface GameSummary {
  id: string;
  title: string;
  players: string[];
  first_seat: number;
  move_count: number;
  created_at: string;
  updated_at: string;
}

export const SEAT_NAMES = ["South", "East", "North", "West"] as const;
export const SEAT_SHORT = ["S", "E", "N", "W"] as const;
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
