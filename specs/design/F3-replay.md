# F3 — Replay with playback controls: design

Status: implemented · Last updated: 2026-12-08 · Requirements: [F3 in feature-requirements.md](../feature-requirements.md#f3--replay-with-playback-controls)

## Summary

- A fourth tab on the game page, **Replay**, beside Setup, Play and Display. It has its own
  URL, `/games/:id/replay?move=12`, so a link opens the replay at a given move (F3.8).
- The state at every move is worked out **in the browser from the `Game` the API already
  sends**. This does not port the rules engine. The server has already checked every move
  and set each placed tile's orientation (`inner`/`outer`). Showing the first *n* moves
  only means taking a prefix of the data, and a pure `timeline.ts` does that. There is no new
  endpoint and no new game column (F3.4). A fixture made by the backend engine checks that
  the client prefixes match `engine.replay` at every move.
- Playback is driven by **time, not timers**: a pure function maps the moves, the
  durations and the speed to a list of segments (*think*, then *move*), and
  `frameAt(t)` says what to draw at time `t`. Play moves `t` forward; pause freezes it; a step
  or a scrub sets it. F4 (video) can then render any frame without running the UI.
- The 1× durations per thinking level (defaults N 1 s, S 2 s, M 4 s, L 8 s), the *uniform
  pace* switch (every move waits the N duration), the tile's move time and the last speed
  are stored on the user. They go in a new nullable
  `users.replay` JSON column, changed through the existing `PATCH /api/auth/me` (F3.3).
- The table (`DominoTable`) gets an optional `replay` overlay prop: a highlight on the
  player who is thinking, a "pass" bubble, and the moving tile. The **countdown** with the
  thinking level is in the side panel only, so the table picture stays clean.
- Ships in two pull requests: (1) timeline and table overlay, (2) controls, settings and URL.
  Docs and screenshots are left out until they are requested.

## Goals and non-goals

Goals: requirements F3.1 to F3.9. A replay core (timeline, frame, overlay) that F4 can
drive frame by frame, and that F7 can drive from a teacher's position.

Non-goals:

- **F3.10 bookmarks** (Could). Left for later (see [Decisions](#decisions)).
- Sharing a replay with someone who is not the owner or an admin. A `?move=12` link opens
  only for people who can already open the game; anyone else gets the usual 404. Sharing
  with a class is F7.2.
- Hiding hands from the browser. As in F2, hidden hands are a display choice. The `Game`
  payload still carries every hand.
- Animating the whole line when a new tile makes the layout bend or shrink differently.
  Earlier tiles jump to their new place (see [Animation](#animation)).

## Current state

| Area | Today | Change for F3 |
| --- | --- | --- |
| State per move | Only the final state (`game.state`, from `engine.replay` in `games.to_out`) | `timeline.ts` builds the snapshot after each of the *n* moves from `game` |
| `placed[]` | Carries `index` (move number), `inner`, `outer`, `thinking` | Used as is; a prefix is `placed.filter(p => p.index < n)` |
| `passes[]` | `{seat, thinking}` with no move index | Rebuilt from `game.moves`, which keep the order |
| `layoutLine(placed, layout)` | Lays out the line from scratch | Called with the prefix. The Display tab did the same at that move, so the table is the same |
| `DominoTable` | Draws `state`; `▶` on `current_seat` | New optional `replay` prop for the overlay |
| Tabs | `setup`, `play`, `display`, kept in page state | Adds `replay`; the tab moves into the URL |
| `effectiveVisibility` | All visible on Setup and Play; the saved setting on Display | Replay works like Display |
| User settings | `language` only | Adds `replay` (durations, uniform pace, move time, speed) |
| Result block | Inline in the Play tab | Moves to a `ResultSummary` component, used by Play and Replay |

## Positions and numbering

- A game with `N` moves has `N + 1` **positions**, `0..N`. Position `p` is the table after
  the first `p` moves. Position 0 is the hands as dealt, with the opener to play.
- The scrubber has one tick per move (passes included, F3.1), and the knob sits on the
  current position. "Move 12" in the UI and in `?move=12` means position 12: the table right
  after move 12. Its tile has badge 12 when tile numbers are on, so it matches the Display
  tab after move 12.
- A missing or bad `move` parameter opens at position 0. A value above `N` is clamped to `N`.

## Data: `frontend/src/domino/timeline.ts` (new, pure)

```ts
export interface Snapshot {
  position: number;                 // 0..N
  hands: Tile[][];                  // initial hands minus tiles played before `position`
  placed: PlacedTile[];             // game.state.placed with index < position
  passes: { seat: number; thinking: Thinking }[];
  ends: [number, number] | null;    // from the last placed tile on each end
  current_seat: number | null;      // seat of move `position`, or the final state's at the end
  result: GameResult | null;        // only at position N, from game.state
}
/** Snapshot after `position` moves; a GameState-shaped object DominoTable can draw as is. */
export function snapshotAt(game: Game, position: number): GameState;
export function snapshots(game: Game): GameState[];   // all N + 1, memoised per game
```

The snapshot is returned as a `GameState` (with `legal_moves: []`, `forced: false`, and
`status` as `"playing"`, or the final status at `N`). `DominoTable` then needs no second code
path.

`ends` comes from the prefix. The first tile gives `[outer, inner]`. Then each tile sets
`ends[tile.end] = outer`. This is the same rule as `apply_move`, and it uses only fields
the server worked out.

If `game.state` is `null` (setup incomplete), the Replay tab shows the same notice as Play
and has no controls.

### Checking it against the engine

`backend/scripts/export_replay_fixture.py` follows the pattern of `export_error_codes.py`.
It plays two fixed games through `engine.replay` and writes
`frontend/src/domino/replay-fixture.json`: the `Game` payload, plus `state_to_dict` after
every prefix. The two games are one domino with passes, and one blocked game.

- `timeline.test.ts` checks that `snapshotAt(game, p)` matches the engine's state for every
  `p`, field by field (`hands`, `placed`, `passes`, `ends`, `current_seat`, `result`).
- `test_replay_fixture.py` fails when the fixture is stale, as `test_errors.py` does for
  error codes.

This is how the acceptance criterion "stepping shows the same table as the Display tab at
that move" is tested.

## Timing: `frontend/src/domino/playback.ts` (new, pure)

```ts
export type Durations = Record<Thinking, number>;          // seconds at 1x
export const DEFAULT_DURATIONS: Durations = { N: 1, S: 2, M: 4, L: 8 };
export const SPEEDS = [0.5, 1, 1.5, 2, 4] as const;
export const DEFAULT_MOVE_TIME = 0.6;                      // tile flight / pass bubble, at 1x

export interface ReplaySettings {
  durations: Durations;
  uniform: boolean;        // every move waits durations.N
  move_time: number;       // seconds at 1x (snake case, as the API sends it)
  speed: Speed;
}

export interface Segment {
  move: number;            // index of the move (0-based); position before = move
  phase: "think" | "move";
  start: number; end: number;  // seconds on the replay clock
  level: Thinking;         // thinking level shown in the countdown
}
export function buildTimeline(moves: MoveRecord[], s: ReplaySettings): Segment[];
export interface Frame { position: number; segment: Segment | null; progress: number }
export function frameAt(timeline: Segment[], t: number): Frame;
export function timeOf(timeline: Segment[], position: number): number; // start of think(position)
```

- Each move `i` gets two segments. First a **think** segment of `durations[level] / speed`,
  where `level` is `moves[i].thinking`, or `N` when *uniform pace* is on. Then a **move**
  segment of `move_time / speed`.
- The pause before a move is the think segment only. So an `L` move waits exactly 8 s at
  1× and 4 s at 2× (the acceptance criterion), and the tile flight comes on top of that.
- Forced moves are stored as `N` (no thinking recorded), so they get the short pause with
  no special case.
- `frameAt` uses binary search, so it costs O(log N) per animation frame. Position at time
  `t` = moves whose *move* segment has ended.
- Tests in `playback.test.ts`: the 8 s and 4 s pauses, uniform pace (N for all), move time, every speed,
  `frameAt` at segment edges, and `timeOf(frameAt(t).position) <= t`.

### The clock: `frontend/src/domino/useReplayClock.ts`

A small hook that owns `t` and `playing`. While playing, a `requestAnimationFrame` loop moves
`t` forward by real elapsed time. It stops at the end of the timeline. Controls map onto it:

| Control | Effect on the clock |
| --- | --- |
| Play / pause (space) | toggles `playing`; play at the end restarts from 0 |
| Step forward (→) | pause, `t = timeOf(position + 1)` |
| Step back (←) | pause, `t = timeOf(position − 1)` |
| Start / end (Home / End) | pause, `t = 0` / `t = total` |
| Scrubber | pause, `t = timeOf(value)` |
| Speed change while playing | rebuild the timeline and keep the same position and the same fraction of the current segment |

The page re-renders on **position changes**, not on every frame. The rAF loop compares
`frameAt(t).position` and the segment with the last values and sets React state only when
they change. Smooth motion inside a segment (the panel's countdown bar, the tile flight) uses CSS and Web
Animations, with a duration equal to the segment's length (see below). This is what keeps a
28-move hand smooth on a phone (acceptance criterion).

## Table overlay (`Table.tsx`)

New optional prop:

```ts
replay?: {
  thinking?: { seat: number };                          // highlight the seat's label
  pass?: { seat: number };                              // "pass" bubble on the label
  flying?: { index: number; from: { x: number; y: number; angle: number }; duration: number };
};
```

- **Thinking (F3.5)**: the seat's label gets a highlight. The `▶` and bold already show the
  current seat; this adds a soft glow behind the label. Nothing else is drawn on the table:
  the countdown is in the panel (see [Replay tab UI](#replay-tab-ui-gamepage--componentsreplaycontrolstsx)).
- **Pass**: a bubble with `t("table.pass")` by the seat's label for the move segment. The
  label's "passed N" counter goes up at the next position, as it does today.
- **Tile flight**: during a move segment the table draws position `p + 1`. The new tile (by
  `index`) is wrapped in a `<g>` that a Web Animation moves from `from` to its place in the
  line. This needs no React render per frame.

### Animation

- `from` is the tile's slot in the hand at position `p` (the `handTransform` the table
  already uses). For a **hidden hand** it is always the middle slot. The real slot would
  show where the tile sat in the sorted hand, and so give away what is still held. The
  overlay leaks nothing else. While a hidden seat thinks, its backs stay backs.
- When adding a tile makes `layoutLine` lay earlier tiles out differently (a new bend
  further back, or a smaller scale), those tiles jump at the start of the flight. This is
  rare and is accepted for now (non-goal).
- With `prefers-reduced-motion`, the flight and the countdown bar are skipped. Tiles appear
  in place, and the countdown shows only its number.

## Visibility (F3.7)

`GameTab` gains `"replay"`. `effectiveVisibility` treats Replay like Display: the saved
`visible_hands`, or all hands while *reveal* is on. The Replay tab has its own **Reveal**
button. This closes F2's decision 2 ("reconsider a shortcut with F3"): the proposal is the
`R` key on the Replay tab only. Played tiles always show (F2.6), and so does the tile in
flight.

## Replay tab UI (`GamePage` + `components/ReplayControls.tsx`)

Panel, top to bottom:

1. **Transport**: ⏮ start · ◀ step back · ▶/⏸ play-pause · ▶ step forward · ⏭ end. These are
   icon buttons with `aria-label`s from `t()`.
2. **Scrubber**: a native `<input type="range" min=0 max=N>`, which gives keyboard and
   screen-reader support. Under it, a strip of `N` ticks: each is coloured by the mover's
   pair, passes are hollow, and S/M/L moves have a thinking-colour dot. Clicking a tick goes
   to that move. Next to it: "Move 12 of 28".
3. **Speed**: a segmented control 0.5× · 1× · 1.5× · 2× · 4×, with numbers shown through
   `useFormat()`.
4. **Uniform pace** checkbox (every move waits the N time), and a **Timing…** disclosure:
   four number inputs (N, S, M, L, seconds at 1×, 0–30 in steps of 0.5), a *move time*
   input (0.2–3 s at 1×, steps of 0.1) and *Reset to defaults*.
5. **Now** (F3.5): during a pause, the thinking player's name, the level letter in its
   `THINKING_COLORS` colour with its translated legend ("L · long"), the seconds left
   (updated once a second) and a bar that empties over the pause. The bar is a CSS
   `transform: scaleX` animation of the segment's length; `animation-play-state: paused`
   stops it on pause. The letter is not translated (F1.9). During a move: "East plays 6-4
   towards Ana" / "North passes", reusing the Play tab's move wording.
6. **Result** (F3.9), at position `N`: the `ResultSummary` component taken out of the Play
   tab, with no change to its text.
7. **Reveal** button, as on Display.

The table on the Replay tab is never `interactive`. The bend toggles and tile clicks stay
on Play.

### Keyboard (F3.6)

A `keydown` listener on `window` runs only while the Replay tab is open. It does nothing
when the focus is in an `input`, `select`, `textarea` or `[contenteditable]`, except the
range scrubber, which handles ←/→ itself. Keys: space = play/pause (with `preventDefault`,
so the page does not scroll), ←/→ = step, Home/End = start/end, R = reveal.

### URL (F3.8)

- Routes: `/games/:id` (as today), plus `/games/:id/:tab` for `setup|play|display|replay`.
  The tab is read from and written to the URL with `navigate(..., { replace: true })`, so
  the back button does not go through every tab.
- On the Replay tab, `?move=<p>` follows the position. It is updated (with `replace`) when
  playback pauses or the user steps, not on every frame while playing.
- A **Copy link** button copies `location.href` at the current position.
- The load rule "open on Play when moves exist" still applies, but only when the URL names
  no tab.

## User settings (F3.3)

Backend:

- Model: `users.replay: JSON | None` (`None` = defaults). Migration
  `0004_user_replay_settings` adds a nullable JSON column, with no data change.
- Schema: `ReplaySettings` in `schemas/user.py`:
  `durations: dict[Thinking, float]` (all four keys, each `0 <= x <= 30`),
  `uniform: bool = False`, `move_time: float = 0.6` (`0.2 <= x <= 3`),
  `speed: Literal[0.5, 1, 1.5, 2, 4] = 1`. `UserOut.replay` is
  `ReplaySettings | None`, and `MeUpdate.replay` is `ReplaySettings | None` (`null` resets to
  defaults). Bad values give the usual 422, so no new error code is needed.
- `update_me` sets `user.replay` when `"replay" in model_fields_set`, as it does for
  `language`.
- Tests in `test_api.py`: `GET /me` returns `replay: null`; a good `PATCH` round trip; a
  `PATCH` with a missing level, a negative duration, a move time out of range or an unknown speed is rejected; `null`
  resets.

Frontend: `User.replay` in `types.ts`; `api.auth.updateMe({ replay })` in `client.ts`;
`useReplaySettings()` reads `user.replay ?? defaults` from `AuthContext`. A change is applied
at once and saved after a 500 ms debounce, so dragging a number does not send one PATCH per
step. The README API table gets the new field.

## i18n

New keys in `en.json` and `es-ES.json` (checked by `catalogue.test.ts`):
`game.tabs.replay`, `game.replay.{play,pause,stepBack,stepForward,start,end,scrubber,
position,speed,uniform,timing,durations,durationsHelp,moveTime,resetTiming,copyLink,
linkCopied,thinking,secondsLeft,plays,passes,noState}`, `table.pass`. Seat names, thinking legends and result
text reuse existing keys. "Pass" in Spanish is *paso* (vocabulary to review with F1.7).

## Work plan

**PR 1 — replay core (nothing visible yet)**

1. `timeline.ts` + `timeline.test.ts`; `export_replay_fixture.py`, the fixture, and the
   backend staleness test.
2. `playback.ts` + `playback.test.ts`; `useReplayClock`.
3. `Table.tsx` `replay` overlay (thinking highlight, pass bubble, tile flight), and the hidden
   hand middle-slot rule. A static-render test in `Table.test.ts` checks that a hidden seat
   that is thinking still draws only backs, and that the flight starts from the middle slot.

**PR 2 — the Replay tab**

4. Backend `users.replay`: model, migration, schema, `PATCH /me`, tests; `types.ts`,
   `client.ts`, README API table.
5. Routes with a tab segment, `?move=`, and Copy link.
6. `ReplayControls`, `ResultSummary` taken out of the Play tab, keyboard, reveal, and i18n
   in both locales.
7. `make test`, then a manual check in the browser. Use a 28-move game at 1× and 2× and
   check the L pause with a stopwatch. Hide east and check the backs and the flight from the
   middle slot. Open `?move=12` in a new tab. Run a phone emulation in Chromium with 4× CPU
   throttling and look at the performance trace for dropped frames.

Not in these PRs unless asked: user guide pages (a new *Replay* page and its `.es.md`
twin), screenshots, and seed data. The user guide will need a new Replay page, and the game
page overview will need to mention the fourth tab.

## Acceptance checks

| Criterion | How it is checked |
| --- | --- |
| L move: 8 s pause at 1×, 4 s at 2× | `playback.test.ts`; stopwatch in the manual check |
| Stepping shows the same table as Display at that move | Engine fixture vs `snapshotAt` for every position |
| 28 moves with no dropped frames on a mid-range phone | No React render per frame; CSS / Web Animations; throttled-CPU trace |
| Visibility applies during the replay | `effectiveVisibility` test for `replay`; static-render test |
| `?move=12` opens at move 12 | Unit test of the parameter parse/clamp; manual |
| Result shown at the end | `ResultSummary` at position `N`; same text as the Play tab |

## Alternatives considered

- **A server endpoint with a snapshot per move** (`GET /games/{id}/timeline`). It is
  correct by construction, but adds a round trip and a payload about 30× the game's for
  something the client can take as a prefix. It will be worth having when the server must
  hide hands (F5, F7), and the `Snapshot` shape is chosen so it can move there unchanged.
- **Porting the engine to TypeScript.** This means two engines to keep in step. The prefix
  approach needs no rules at all, because the server has already applied them.
- **`setTimeout` chains for playback.** They drift, they are hard to pause in the middle of
  a pause, and they give F4 nothing to render from. The time-based timeline avoids all
  three.

## Decisions

Taken on 2026-12-08:

1. **Tab or page**: a fourth tab on the game page.
2. **Uniform pace**: every move waits the N duration; no separate setting.
3. **Move time** (the tile flight and the pass bubble): a user setting, `move_time`, default
   0.6 s at 1×.
4. **Countdown**: in the side panel only, not drawn on the table. The table shows only the
   highlight on the thinking player, the pass bubble and the moving tile. F4 decides on its
   own whether the video shows a countdown.
5. **Bookmarks (F3.10)**: later, outside this feature's PRs.

## Implementation notes

Added on 2026-12-08, where the code differs from the plan above or adds to it:

- `ReplaySettings` lives in `api/types.ts` (it is API data) with `SPEEDS`; defaults,
  clamping (`replaySettings()`) and the timeline are in `domino/playback.ts`. The settings
  are applied at once and saved through `setReplay` in `AuthContext`, 500 ms after the
  last change.
- Routes: `/games/:id` and `/games/:id/:tab`. The page opens the replay at `?move=` the first
  time the Replay tab is shown for a game, and writes the position back while paused.
- Space on a focused button presses that button (as anywhere else), so the shortcut
  plays/pauses when the focus is elsewhere. The scrubber keeps its own arrow, Home and End
  keys.
- A tile's thinking mark appears when it lands, not during its flight.
- Performance: `DominoTable` lays the line out from `state.placed` (not the state object),
  through `cachedLayoutLine`, and the page lays out the next position while the player
  thinks. Measured on a Pixel 5 emulation with 4× CPU throttling, production build, 4×
  speed: about 17 ms per frame on average and 3–4 frames over 34 ms in 9.5 s. The React
  dev build drops about 12 frames in the same run.
- Fixed on the way: a later `.game-body` rule in `styles.css` overrode the narrow-screen
  layout, so on screens under 1100 px the table had no width. The table now goes above the
  panel there, and the tabs are tighter under 600 px.
- `frontend/src/domino/replay-fixture.json` is generated, so it is in `.prettierignore`.
