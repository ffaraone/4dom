# F2 — Tile visibility per player: design

Status: implemented · Last updated: 2026-12-08 · Requirements: [F2 in feature-requirements.md](../feature-requirements.md#f2--tile-visibility-per-player)

## Summary

- A new `layout.visible_hands: [bool, bool, bool, bool]` (seat order south, east, north,
  west) says which hands are face up. A missing value means all visible, so existing games
  don't change.
- A hidden hand is drawn as face-down tile backs. A back has no pips, no `<title>` and no
  tile in its React key, so a hidden tile cannot be read from the page or from an SVG/PNG
  export.
- The Display tab gets four seat toggles and presets (*all*, *none*, *one player's view*,
  *one pair's view*), plus a *reveal* button that shows every hand without saving.
- Hiding applies only to the Display tab (and so to exports). Setup and Play always show
  every hand, because that is where the hands and moves are recorded.
- No backend logic changes. `layout` is already a free JSON column; we only add a light
  validation of the new key. No migration.
- Ships in one pull request. Documentation and screenshots are left out until they are
  requested (see `AGENTS.md`).

## Goals and non-goals

Goals: requirements F2.1 to F2.6, and a `DominoTable` that F3 (replay) and F4 (video) can
use with no further work.

Non-goals:

- **Keeping hidden tiles away from the browser.** In F2 the only viewer is the owner (or an
  admin), who typed the hands in, so hidden hands are a teaching display choice, not a
  secret. The API keeps sending every hand. Keeping hands on the server ("Hidden
  information" in the cross-cutting requirements) comes with F5 and F7, where the viewer is
  not the owner.
- F2.7 (per-viewer visibility in a class), which belongs to F7.

## Current state

| Area | Today | Change for F2 |
| --- | --- | --- |
| `layout.show_hands` | One switch: draw all four hands or none (the hand band shrinks) | Kept, with the same meaning: "show the hands area". `visible_hands` decides face up or face down inside it |
| `Table.tsx` hands | Every tile drawn face up with `title="6-4"` | Per seat: face up, or `n` tile backs |
| `Tile.tsx` | `DominoTile` only draws faces | New `TileBack` and a `tile-back` gradient in `TileDefs` |
| Display tab | Checkboxes for hands, labels, numbers and bends | New "Visible hands" group |
| Tiles already played | Always face up on the table | Unchanged; this is F2.6 |

Why keep `show_hands` instead of replacing it: *no hands area* (a compact picture of the
line) and *hands face down* (tiles still counted) are different pictures, and both are
useful. Replacing it would also need a data migration of the existing layouts.

## Data model

```ts
// frontend/src/api/types.ts, LayoutSettings
/** face up (true) or face down (false) per seat; missing = all face up */
visible_hands?: [boolean, boolean, boolean, boolean];
```

Backend (`schemas/game.py`): a `field_validator` on `layout` in `GameCreate` and
`GameUpdate`. If `visible_hands` is there it must be a list of exactly four booleans;
otherwise the request fails with the usual 422. Other layout keys stay free-form. One test in
`test_api.py` covers both a good and a bad payload.

## Frontend design

### `frontend/src/domino/visibility.ts` (new, pure)

```ts
export type Visibility = [boolean, boolean, boolean, boolean];
export const ALL_VISIBLE: Visibility;
export function visibleHands(layout: LayoutSettings): Visibility;  // default and sanity
export type Preset = "all" | "none" | "seat" | "pair";
export function preset(kind: Preset, seat?: number): Visibility;  // pair = seat + partnerOf(seat)
export function matchPreset(v: Visibility): { kind: Preset; seat?: number } | null;
/** what the table actually draws: all on Setup and Play, else saved setting unless revealed */
export function effectiveVisibility(v: Visibility, opts: { tab: Tab; reveal: boolean }): Visibility;
```

`matchPreset` lets the preset buttons show which preset is active (*east's view*, *the
north–south pair*). It returns `null` for a custom mix. Tests go in `visibility.test.ts`:
defaults, every preset for every seat, partners, round trip through `matchPreset`, and
reveal over a hidden setting, and Setup/Play always all visible.

### Tile back (`Tile.tsx`)

`TileBack({ unit, cx, cy, angle })`: the same 2 × 1 rounded rectangle, shadow and bevel as a
face, filled with a new `tile-back` gradient. It has a darker body and a simple centre mark
so it reads as a back on every theme (paper included). No pips and no `title`.

### `Table.tsx`

- A new prop, `visibility?: Visibility` (the effective value, already worked out by the
  page). Default: all visible.
- In the hands loop: a face-up seat draws as today. A face-down seat draws
  `hand.length` `TileBack`s at the same `handTransform` positions, with index keys
  (`back-${seat}-${i}`), not sorted by tile. They have no click handler and no highlight.
- Labels, "opens" and "passed N" stay the same for hidden seats. The number of backs is the
  tile count (F2.2, and the acceptance criterion "seven backs at east, fewer as east plays").
- Geometry doesn't change: a back has the size of a tile, so the band, label positions and
  `layout.ts` are untouched.

### Which tab shows what

| Tab | Visibility used | Reason |
| --- | --- | --- |
| Setup | All face up, always | The hands are being typed in |
| Play | All face up, always | Moves are being recorded: the recorder clicks the tiles of the seat to move and knows every hand anyway. This also meets the acceptance criterion "legal tiles stay selectable" |
| Display | Saved setting (or all, while *reveal* is on) | What gets exported |

The page works this out with `effectiveVisibility` and passes it to the single
`DominoTable`, which is shared by all tabs.

### Display tab UI

Under the *Show hands* checkbox (and disabled when it is off), a "Visible hands" group:

- Four checkboxes with the seat and player name: *South (Ana)*, *East (Luis)*, …
- Preset row: **All**, **None**, a *View of…* select (four seats) and a *Pair…* select (the
  two pairs, named with the existing `game.pair` string, "Ana & Marta"). Picking one writes
  `visible_hands` through `setLayout`, like the other display settings. The active preset is
  marked with `matchPreset`.
- **Reveal** (F2.5): a toggle button, in page state only, never saved. It resets when the
  game or the tab changes. While it is on, a short note says that exports show all hands.

New i18n keys in `en.json` and `es-ES.json` (`game.display.visibleHands`,
`game.display.preset.{all,none,view,pair}`, `game.display.reveal`,
`game.display.revealOn`, `game.display.revealHelp`). Seat names reuse `seats.*`. Nothing new
is drawn as text in the SVG.

### Export (F2.4)

`downloadSvg` and `downloadPng` serialise what is on screen, so exports follow the
visibility already. A test (`components/Table.test.ts`) checks that a hidden tile leaves no trace: it renders
the table to static markup with `react-dom/server` and asserts that hidden seats draw only
backs, with none of their tiles' titles or pips. It uses `createElement`, so the Vitest
config stays as it is. Replay (F3) and video (F4) will pass the same `visibility` prop.

## Work plan (one PR)

1. `visibility.ts` + `visibility.test.ts`.
2. `TileBack` + `tile-back` gradient; the `visibility` prop in `Table.tsx`.
3. `GamePage`: compute the effective visibility per tab; Display tab controls, presets and
   reveal; i18n keys in both locales.
4. Backend: validate `layout.visible_hands`; test in `test_api.py`; `types.ts`.
5. Export test (static render, no leak).
6. `make test`, then a manual check in the browser: hide east, record a few moves, check the Display tab, export
   PNG and SVG, reload.

Not in this PR unless asked: user guide pages (`docs/games/…` and the `.es.md` twins),
screenshots, and demo seed data with hidden hands.

## Acceptance checks

| Criterion | How it is checked |
| --- | --- |
| Hiding east shows seven backs that drop as east plays | Manual, plus a static-render test counting backs |
| Saved with the game, same after reload and in exports | `setLayout` persists it; export serialises the screen; API test round trip |
| Play tab still works with hidden hands | Play ignores the setting; `effectiveVisibility` test |
| Played tiles always visible | The line rendering is untouched |
| No hidden tile in the export | Static-render test |

## Decisions

Taken on 2026-12-08:

1. **Play tab**: hands are never hidden while recording. Setup and Play always show every
   hand; the setting applies to the Display tab and exports only.
2. **Reveal shortcut**: none for now, only the button. To reconsider with F3 (replay).
3. **Tile-count label** next to a hidden hand: no. The tile backs show the count.
