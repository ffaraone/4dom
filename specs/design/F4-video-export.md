# F4 — Video export with commentator: design

Status: approved · Last updated: 2026-12-14 (cover, F4.15–F4.18: draft) · Requirements: [F4 in feature-requirements.md](../feature-requirements.md#f4--video-export-with-commentator)

## Summary

- **The video is made in the browser and kept on the server.** The browser encodes it to
  **MP4 (H.264 + AAC)** with **WebCodecs** and writes the file with
  [Mediabunny](https://mediabunny.dev/) (MPL-2.0, pure TypeScript, no WASM, no ffmpeg). The
  server does no encoding. When the user saves, the finished MP4 is uploaded and stored with
  the game, so it can be watched and downloaded again as often as needed (F4.13, now a
  **Must**). Nothing is uploaded before the user presses *Save* (F4.11).
- There are **two ways to make a video**, and they share one frame compositor:
  - **Plain export** (F4.1–F4.6): the replay alone, with no commentator, so no camera and no
    sound. It is rendered **offline**: F3's timeline already says what to draw at any time `t`
    (`frameAt(t)`), so the exporter computes each frame at `t = 0, 1/30, 2/30 …`, draws it on
    a canvas and hands it to the encoder with an exact timestamp. It does not have to wait for
    the replay to play, so it is much faster than real time and cannot drift.
  - **Commentary** (F4.7–F4.12) is recorded **live**, because a person is talking over it.
    The commentator drives the replay with **every playback control** of the Replay tab
    (play, pause, step back and forward, start, end, the scrubber, speed, reveal, and their
    keys) while recording. On every animation frame the compositor draws whatever the replay
    shows plus the camera PIP onto a canvas, and the canvas and the microphone are encoded
    together into the same MP4 (see [Commentary](#commentary-f47f412)).
- The **compositor** (`domino/video/compose.ts`) does not use the live DOM. For each position
  it rasterises the table SVG once (cached as an `ImageBitmap`), then each frame paints that
  bitmap, the flying tile, the overlay (thinking glow, pass bubble), the info strip (names,
  countdown, caption) and the PIP with the canvas 2D API. The flight pose comes from a pure
  `flightPose(from, to, progress)` that `Table.tsx`'s Web Animation uses too, so the video
  and the screen move the tile the same way.
- Frame formats: **landscape 1920×1080** and **portrait 1080×1920**. In portrait the table is
  drawn upright at full width, with the info strip and the PIP under it.
- **Storage**: a new `videos` table for the metadata and the files on disk in a media
  directory (outside Postgres), behind a small storage interface so S3-compatible storage can
  come later. A per-user quota and a maximum file size are settings.
- **Branded for publishing**: every video carries the platform's name and logo,
  **Capicúa** (see [Brand](#brand-capicúa)), on a designed backdrop, so a file can go to
  YouTube (landscape) or YouTube Shorts and WhatsApp (portrait) as it is.
- Ships in four pull requests: (0) a spike that checks encoding on the target browsers,
  (1) plain export with download, (2) server storage, the game's video list and the brand,
  (3) commentary. F4.14 (drawing) is left out. Docs and screenshots are left out until they
  are requested.

## Goals and non-goals

Goals: requirements F4.1 to F4.13, and the three acceptance criteria.

Non-goals:

- **F4.14, drawing on the table** (Could). The compositor has a layer for it, but no UI.
- **Sharing videos with other people.** A video is seen by the game's owner and admins, like
  the game. Sharing with a class is F7.2 and F7.6.
- **Sound effects** (a click when a tile lands). Not asked for.
- **Encoding or converting on the server.** The server stores the bytes it gets. It checks
  that they are MP4, but does not re-encode or make thumbnails (see
  [Alternatives](#alternatives-considered)).
- **Browsers that cannot encode H.264 or AAC.** They get a clear "not supported in this
  browser" message instead of the buttons. There is no WebM, no Opus fallback and no
  polyfill. Saved videos can still be watched and downloaded from any browser.

## Current state

| Area | Today | Change for F4 |
| --- | --- | --- |
| Replay timing | `buildTimeline` / `frameAt(t)` / `timeOf` in `playback.ts`, pure | Used as is. The move range is the clock interval `[timeOf(a), timeOf(b)]` (`planVideo`) |
| Table at a position | `snapshotAt(game, p)` (`timeline.ts`) + `DominoTable` | Rendered off screen to SVG markup with `renderToStaticMarkup`, as `scripts/render-sample.tsx` already does |
| Tile flight | Web Animation inside `Flight` (`Table.tsx`), CSS `cubic-bezier(0.3, 0.7, 0.4, 1)` | The pose maths moves to a pure `flightPose()`, used by `Flight` and by the compositor |
| SVG → raster | `downloadPng` (`export.ts`): SVG blob → `<img>` → canvas | Taken out as `rasterise(svg, w, h): Promise<ImageBitmap>`, used by PNG and video |
| Downloads | `download(blob, name)` in `export.ts` (not exported) | Exported and reused |
| Visibility | `effectiveVisibility(tab, saved, reveal)` | The video uses the Replay rule: the saved setting; in commentary, *reveal* too |
| Move wording | "East plays 6-4 towards Ana" in `ReplayPanel` | Moved to a shared `describeMove()` for the captions (F4.6) |
| Result text | `ResultSummary` component | Its text goes into a `resultLines()` function for the end card |
| File storage | None: everything is in Postgres | New media directory + `videos` table (see [Server storage](#server-storage-f413)) |
| User settings | `users.language`, `users.replay` | Adds `users.video` (see [User settings](#user-settings)) |

## Encoding: what the browsers can do

This is the main technical risk, so PR 0 measures it before any UI is built.

| Need | API | Check at run time |
| --- | --- | --- |
| H.264 video, 1080p, 30 fps | `VideoEncoder` (WebCodecs), `avc1.640028` (High 4.0) | `VideoEncoder.isConfigSupported` |
| AAC audio (commentary only) | `AudioEncoder`, `mp4a.40.2` | `AudioEncoder.isConfigSupported` |
| Camera and canvas frames to the encoder | Mediabunny `CanvasSource`, `MediaStreamVideoTrackSource`, `MediaStreamAudioTrackSource` | Feature detection |
| MP4 file | Mediabunny `Output` + `Mp4OutputFormat` (`fastStart: "in-memory"`, so phones can play it while it downloads) | — |

- One `capabilities()` function runs these checks once and the UI follows from them. Plain
  export needs H.264. Commentary needs H.264 **and** AAC. Without them the button is disabled
  and the help text says why. Chrome on Linux, Firefox on Linux and open-source Chromium builds
  have no AAC encoder (see [Spike results](#spike-results-pr-0)), so on those browsers only
  plain export is offered. Open-source Chromium builds have no H.264 encoder either.
- **A test recording before commentary.** `isConfigSupported` is not enough on its own: in
  the spike, Firefox said yes to the encoders, but its microphone source never started. So the
  set up view records one second of canvas and microphone with the chosen settings, and
  offers *Record* only when both tracks produced packets.
- **Bitrate**: a ceiling of 4 Mb/s. The encoder spends far less on a mostly flat table: the
  spike measured about 0.85 Mb/s (6 MB a minute) for a plain export and 1.2 Mb/s (9 MB a
  minute) with a moving camera picture, at 4 and 6 Mb/s alike. A 10-minute lesson is then
  about 90 MB, under WhatsApp's limit of about 100 MB.
- **Keyframes** every 2 s, so a phone, or the `<video>` player of a saved file, can seek.
- PR 0's results are in [Spike results](#spike-results-pr-0). The browsers that could not be
  run here (Safari, iOS, Android, Chrome on Windows and macOS) are still to be checked on
  real devices.

## Frame composition: `frontend/src/domino/video/compose.ts` (new)

```ts
export type Orientation = "landscape" | "portrait";
export const FRAME = { landscape: [1920, 1080], portrait: [1080, 1920] } as const;

export interface VideoOptions {
  orientation: Orientation;
  range: [from: number, to: number];      // positions a..b (0..N), F4.2
  titleCard: boolean;                     // F4.5
  endCard: boolean;                       // F4.5
  captions: boolean;                      // F4.6
  countdown: boolean;                     // the thinking countdown in the info strip
}

export interface FrameInput {
  frame: Frame;                           // from playback.ts
  visibility: Visibility;
  pip?: { video: HTMLVideoElement; place: PipPlace };   // commentary only
}

/** Prepares the cached bitmaps for a game and paints one frame on a canvas. */
export interface Compositor {
  prepare(positions: number[]): Promise<void>;          // rasterise ahead of time
  draw(ctx: CanvasRenderingContext2D, input: FrameInput): void;   // synchronous, < 5 ms
  drawCard(ctx: CanvasRenderingContext2D, card: "title" | "end", progress: number): void;
}
export function createCompositor(game: Game, layout: LayoutSettings, opts: VideoOptions,
                                 t: TFunction, format: Formatter): Compositor;
```

### Layers, bottom to top

1. **Background**: the table theme's `bg` colour over the whole frame.
2. **Table base** at position `p`: `DominoTable` rendered to markup for `snapshotAt(game, p)`
   with the frame's visibility, and **without** the tile that is in flight, rasterised once
   to an `ImageBitmap` at the size it is drawn at (no scaling blur). Cached per
   `(position, visibility, flying index)`. A 28-move game needs about 60 bitmaps at about
   8 MB each in GPU memory, so the cache keeps a window of ±3 positions and rasterises ahead
   of playback.
3. **Flying tile**: one bitmap per placed tile, drawn with `ctx.setTransform` from
   `flightPose(from, to, progress)`. `from` is the hand slot, or the **middle slot for a
   hidden hand**, as in F3, so the video gives away nothing the screen does not.
4. **Overlay**: the glow behind the thinking seat's label and the "pass" bubble. They are
   drawn on the canvas at the label positions that `DominoTable` already works out (exported
   as a small `seatAnchors()` helper), not rasterised, so they can fade.
5. **Info strip** (outside the table): player names by pair colour, "Move 12 of 28", the
   thinking countdown (level letter in its colour, its translated legend, a bar that
   empties), and the caption line. Drawn with canvas text in **Inter**: the page waits for
   `document.fonts.load("600 32px 'Inter Variable'")` before it starts. An SVG drawn
   through `<img>` cannot use the page's web fonts, so the strip is drawn on the canvas and
   not inside the SVG.
6. **PIP** (commentary): the camera `<video>` drawn into a rectangle or a circle (clip path),
   with a thin border, at the chosen corner and size.
7. **Recording marks** (commentary, on screen only, never in the file): the REC dot and the
   remaining time.

### Frame layout

| | Landscape 1920×1080 | Portrait 1080×1920 |
| --- | --- | --- |
| Table | Left, fitted to 1440×1080 (the table is 24×14 plus hand bands, about 1.6:1) | Top area, full width 1080, about 680 high, upright |
| Info strip | Right column, 480 wide | Under the table |
| PIP default | Bottom right, over the info column, so it never covers tiles | Bottom right, under the strip |
| Title / end cards | Full frame | Full frame |

The PIP can be put in any of the four corners (F4.9). In landscape the two right corners sit
over the info column, and the left ones over the table's left band (west's hand). The
preview shows this before recording.

### Cards (F4.5)

- **Title card**, 3 s: the Capicúa logo, the four player names by pair, the game's date
  (`useFormat().date`), and "Moves 5–20" when the range is not the whole hand. Fades into the
  first frame.
- **End card**, 3 s: the result lines from `ResultSummary` (domino or blocked, winning pair,
  points as the engine reports them), then the logo and the tagline. When the range ends before the hand ends, the end card
  says "Position after move 20" instead of a result.
- Both are in the exporting user's language (F1.6), through the `t` passed to the compositor.

### Captions (F4.6)

One line per move, shown in the info strip from the moment the move is made (the tile starts
its flight, or the pass bubble appears) until the next move is made: "East plays 6-4 towards
Ana · thought: long" / "North passes". While the next player thinks, the strip still shows
the last move. The wording comes from the same `describeMove()` as the Replay panel, plus the
thinking legend. A caption never names a tile before it leaves the hand, so it gives nothing
away for a hidden hand, and it does not spoil the move while the player thinks.

### Brand: Capicúa

Chosen on 2026-12-12. In domino a *capicúa* is going out with a tile that fits both ends of
the line; the word also means a palindrome. Short form **KPQA** ("ka-pi-qu-a"), for handles
and small spaces. `4dom` stays the code name.

- **Logo** (supplied as SVG on 2026-12-12): the word spelled with seven tiles, a letter on the
  top half and pips on the bottom one, each tile slightly turned; the "ú" tile is raised and
  its accent is a small red tile. Three files in `frontend/src/brand/`, used as they are:
  `capicua-logo.svg` (transparent background: the app and the video),
  `capicua-logo-on-felt.svg` (on the green felt: channel art and thumbnails) and
  `capicua-icon.svg` (the "ú" tile alone on the felt: the favicon, `public/favicon.svg`).
- **Code**: `frontend/src/brand/brand.ts` imports the files (`?raw`), crops the logo to its
  tiles (`LOGO_BOX`, a test checks no tile is cut) and gives the markup at a size. The header's
  `Logo` shows it as an `<img>`; the video rasterises it once. Visible text uses `BRAND`,
  never a literal.
- **In the video**:
  - *Backdrop* (made once per video): the theme's background colour, a soft glow of the felt
    colour behind the table, and a faint grid of pips. The table is drawn without its own
    background box (`DominoTable transparent`), so it sits on the backdrop.
  - *Logo*: at the top of the info column in landscape (its full width), centred above the
    table in portrait, on every frame.
  - *Title card*: the logo, large, then the title, the pairs, the date and the range.
  - *End card*: the result, then the logo and the tagline ("Domino for pairs, explained" /
    "Dominó por parejas, explicado", `brand.tagline`) at the bottom.
  - Landscape 1920×1080 is YouTube's format; portrait 1080×1920 is Shorts', Reels' and
    WhatsApp's. The info strip and the logo stay inside the areas those players cover with
    their own buttons in landscape; in portrait the bottom third is free for the camera PIP.

## Plain export (F4.1–F4.6)

### The range (F4.2)

`planVideo()` (`domino/video/plan.ts`) shows the replay clock from `timeOf(a)` to `timeOf(b)`:
the video shows position `a` first and ends on position `b`, held for 1.5 s (so the last tile
can be seen) before the end card. The dialog shows the resulting length ("about 0:42") from
the plan, cards included, and updates it as the range or the speed changes.

### The render loop (`domino/video/exportVideo.ts`)

```ts
export async function exportVideo(
  game: Game, layout: LayoutSettings, settings: ReplaySettings, opts: VideoOptions,
  i18n: { t: TFunction; format: Formatter },
  onProgress: (fraction: number) => void, signal: AbortSignal,
): Promise<Blob>;
```

1. Build the timeline with the user's replay settings (speed, durations, uniform pace,
   move time: F4.1), then slice it.
2. `compositor.prepare()` for the first positions; an `OffscreenCanvas` at the frame size.
3. For `k = 0 .. frames - 1`: `t = k / 30`; title card, then `frameAt(slice, t)`, then hold
   and end card. Draw, then `canvasSource.add(t, 1/30)`. Every 15 frames: `await` the
   encoder's queue (back pressure: no more than 30 frames waiting), report progress, check
   `signal`.
4. `output.finalize()` → `Blob` (`video/mp4`) → preview, with *Download* and *Save to the
   game*.

- **Progress and cancel (F4.4)**: a modal (`AppModal`) with a progress bar (frames done /
  frames total), the time left, and *Cancel*, which aborts the signal and drops the output.
  The page stays usable behind the modal, but the replay is paused.
- **No audio track**: a plain export has no commentator, so there is nothing to hear.
  Phones and WhatsApp play video-only MP4.
- **Speed**: in the spike, with software encoders in a container, export ran at 2.7× real
  time in Chrome and 1.8× in Firefox. A 20-move export at 2× (about 35 s of video) then takes
  13 to 20 s, plus about 0.2 s per position to rasterise the table. Machines with hardware
  encoders will be faster; the progress bar and *Cancel* matter.
- The rendering runs in the main thread. Moving it to a worker would need the SVG rasterised
  off the main thread, which `<img>` cannot do. It is not needed unless the spike says so.

## Commentary (F4.7–F4.12)

Revised on 2026-12-12 for PR 3: the commentator must be able to use **all the playback
controls** while recording, not only play and pause.

### The idea: the Replay tab, recording

The recording view **is** the Replay tab, with the table replaced by the live canvas: the
same panel, the same transport, the same keys. Nothing new to learn, and every control keeps
working while the recording runs:

| Control (and key) | While recording |
| --- | --- |
| Play / pause (space) | The replay clock runs or stops. The recording **does not stop** when the replay is paused: the commentator talks over a still table, and the video shows that still table for as long as they talk |
| Step back / forward (← →) | Jump to the previous or next position. Going back shows the earlier position again, with its hands and thinking marks, as the Replay tab does |
| Start / end (Home / End) | Jump to the first position of the range, or the last |
| Scrubber | Drag to any position; the video shows the positions passed through as the thumb moves |
| Speed, uniform pace, move time | Change the pace for what follows; the countdown in the strip follows the new pace |
| Reveal (R) | Show or hide the hidden hands (F2.4), for example to explain what a player held |

- **Jumps look intentional**: every jump (a step, start, end, the scrubber, a reveal)
  cross-fades over 150 ms from the last frame to the new one, instead of cutting. Playing
  forward is drawn exactly as in a plain export (tiles fly).
- **The range** of a commentary is the positions the commentator visited: `range_from` and
  `range_to` are the lowest and highest positions shown. The recording begins at the
  replay's position when *Record* is pressed: the set up view says which, and the replay
  controls choose it.
- **What the file shows while paused**: the table, the strip with the countdown frozen at
  what is left, and the camera. A small pause mark (⏸) in the strip, next to "Move 12 of 28",
  tells the viewer the replay is paused, so a still table does not look like a frozen video.
  It can be turned off in the set up view (`pause_mark`, on by default).
- **The cards**: the title card is recorded during the first 3 s after *Record* (the 3-2-1
  countdown runs on screen only, before them), and the replay starts paused on the first
  position after it. *Stop* records the end card for 3 s (the voice keeps recording, so the
  commentator can say goodbye), then the file is finished. Both can be turned off, as in a
  plain export. The end card shows the result only when the commentator reached the end of
  the hand; otherwise "Position after move *n*" for the last position shown.

### Flow

1. **Set up** (*Record with commentary…* on the Replay tab opens the recording view in place
   of the table, with the replay panel still beside it):
   - *Camera and microphone* or *Microphone only* (F4.7). The browser's permission prompt
     comes from `getUserMedia`. If the camera is refused or missing, the view says so and
     continues with the microphone only (acceptance criterion). If the microphone is
     refused, recording cannot start, and the view says why.
   - Device pickers (camera, microphone) from `enumerateDevices`, after permission.
   - PIP: shape (rectangle, circle), size (small, medium, large = 18%, 25%, 33% of the frame
     height) and corner. The PIP can be **dragged** to a corner on the live preview, and it
     snaps to the nearest one (F4.9).
   - Orientation, start position, captions, countdown, pause mark, cards: as in plain
     export.
   - A microphone level meter (`AnalyserNode`), so the user sees that they are heard.
   - The space left in the user's quota (from the video list), and the longest recording
     that fits in it.
   - The one-second test recording (see [Encoding](#encoding-what-the-browsers-can-do)),
     and the camera's first frame (`requestVideoFrameCallback`), before *Record* is enabled.
2. **Record**: a 3-2-1 countdown on screen, then the title card, then the replay at the start
   position, paused. The commentator uses the controls as they like (see the table above).
   Whatever the canvas shows is what the file gets. The REC dot, the elapsed time and the time
   left out of 10:00 (F4.12) show over the view but are not drawn into the file. At 10:00 or
   300 MB the recording stops on its own (end card included in the limit), with a notice.
3. **Stop** → end card → **Preview** (F4.10): the same dialog as a plain export after
   *Export*: a `<video controls>` of the file, the title (default: the game's title), *Save
   to the game* (upload with progress and cancel, `kind: "commentary"`, `has_camera`),
   *Download a copy*, and *Retake* (discard, back to set up). Closing asks for confirmation
   before it discards an unsaved recording.

### Live frames: `domino/video/live.ts` (new)

The plain export asks "what is on screen at video time *t*" (`frameSpecAt`). A commentary
asks "what is on screen now, given the replay clock and what the commentator did", so:

- `liveFrameSpec(timeline, game, snaps, visibility, opts, clockTime, state)` returns the same
  `FrameSpec` as `frameSpecAt`, from the replay clock's time instead of the video's. The
  shared part (which segment, which base picture, the flight progress, the countdown, the
  caption) moves out of `frameSpecAt` into one function both call, so a frame of a commentary
  and a frame of a plain export at the same replay time are identical (a test checks it).
  `state` adds what only a live recording has: paused, revealed, and the cross-fade after a
  jump.
- **Table pictures on demand**: a jump can land on any position, and every picture of a hand
  does not fit in memory (about 60 at 5 MB each). The compositor keeps a cache of 12 and,
  while the replay is paused or playing, prepares the pictures of the positions just before
  and after the current one in idle time. After a jump to a picture that is not ready
  (40 to 200 ms to make), the last frame stays on screen (and in the file) until it is, then
  the cross-fade runs. Reveal prepares the other visibility's pictures the same way.
- The draw loop runs at 30 fps from `requestAnimationFrame`, with `performance.now()`, and
  draws the camera `<video>` into the PIP on every frame.

### Recording pipeline (`domino/video/recordCommentary.ts`)

- Video: the canvas → `canvas.captureStream(30)` → Mediabunny `MediaStreamVideoTrackSource`
  → H.264. Audio: the microphone track (with `echoCancellation`, `noiseSuppression` on) →
  `MediaStreamAudioTrackSource` → AAC. This is what the spike measured on macOS: 30 fps, and
  under one frame between voice and picture over 60 s.
- **Sync** (acceptance criterion): both sources take their timestamps from the same media
  clock, so voice, camera and table stay together. The replay clock is not used for
  timestamps (it stops, jumps and changes speed; the media clock does not). The camera and
  the table are both in the canvas, so they cannot drift apart. PR 3 checks sync with a test
  recording: clap in front of the camera while a tile lands, then compare the audio peak and
  the frame at 0, 5 and 10 minutes.
- **The tab must stay visible.** Browsers slow `requestAnimationFrame` down in background
  tabs, and the canvas would freeze. On `visibilitychange` to hidden the recording keeps the
  audio, shows a warning on return, and the frozen frame stays in the file. This is said in
  the set up view.
- Memory: Mediabunny writes into an in-memory buffer until the user saves. At about 10 MB a
  minute, 10 minutes is about 100 MB. The recording stops at **10 minutes or 300 MB**,
  whichever comes first.
- Wake lock (`navigator.wakeLock.request("screen")`) while recording, so a phone does not
  sleep.
- Camera, microphone and the canvas stream are stopped when the view closes, when the user
  leaves the page, and after *Save* or *Retake*, so the camera light goes off.
- The replay keys stay those of the Replay tab. No key stops the recording (only the *Stop*
  button), so a slip of the hand cannot end a lesson.

## Server storage (F4.13)

Saved videos belong to a game. They can be played in the page and downloaded any number of
times, by the game's owner and by admins, until someone deletes them.

### Model: `Video` (`backend/app/models/video.py`)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID, PK | Also the file name on disk |
| `game_id` | FK `games.id`, `ondelete=CASCADE`, index | |
| `owner_id` | FK `users.id`, `ondelete=CASCADE`, index | The user who saved it; counts in their quota |
| `kind` | `"export"` \| `"commentary"` | |
| `title` | `String(200)` | Editable |
| `size` | `BigInteger` | Bytes, as written to disk |
| `duration` | `Float` | Seconds, read from the file's `mvhd` box |
| `width`, `height` | `Integer` | Read from the video track (1920×1080 or 1080×1920) |
| `has_audio` | `Boolean` | Read from the file (a sound track) |
| `has_camera` | `Boolean` | Sent by the browser |
| `range_from`, `range_to` | `Integer` | Positions a..b |
| `language` | `String(16)` | The language of cards and captions |
| `created_at` | `DateTime(tz)` | |

Migration `0007_videos` adds the table. (`users.video` came with PR 1, in `0006_user_video`.)

### Files: `backend/app/core/storage.py`

- A `Storage` protocol with `save(key, stream) -> size`, `open(key)`, `delete(key)` and
  `path(key)`. The first implementation, `LocalStorage`, writes to `FOURDOM_MEDIA_DIR`
  (default `media/` next to `backend/`), as `videos/<owner_id>/<video_id>.mp4`. An S3 backend
  can be added later behind the same protocol.
- `docker-compose.yaml`: the media directory is a bind mount like `pg_data/`, and it is added
  to `.gitignore`. A backup of the app now means Postgres **and** the media directory; the
  README says so.
- The upload is written to a temporary file in the same directory and moved into place only
  when it is complete and checked, so a broken upload never leaves a half file behind.

### Endpoints (`backend/app/api/videos.py`)

| Method and path | What it does |
| --- | --- |
| `GET /api/games/{id}/videos` | The game's videos, newest first, plus the caller's `usage`, `quota` and `max_size` in bytes |
| `POST /api/games/{id}/videos` | Upload: the request body **is** the MP4 (`Content-Type: video/mp4`), the metadata is in the query string (kind, title, range, `has_camera`, language). Returns the `VideoOut` |
| `GET /api/videos/{id}` | One `VideoOut` |
| `GET /api/videos/{id}/file` | The MP4, with `Range` support (Starlette's `FileResponse`), so the `<video>` player can seek. `?download=1` adds `Content-Disposition: attachment` with a file name from the title |
| `PATCH /api/videos/{id}` | Change the title |
| `DELETE /api/videos/{id}` | Delete the row and the file |

- **Who can see what**: the same rule as games. The video's game must pass `_get_owned`, so
  a non-admin gets **404** for a video of someone else's game. The file URL uses the session
  cookie like every other API call, so a plain `<video src>` and `<a href download>` work
  without a token in the URL.
- **Checks on upload**, each with an `ApiError` code:
  - `videos.too_large` (413): the declared or the real size is over `FOURDOM_VIDEO_MAX_MB`
    (default 300, matching the recording limit). The body is read in chunks and the upload
    is stopped as soon as it goes over, without waiting for the end.
  - `videos.quota_exceeded` (413): the owner's total plus this file is over
    `FOURDOM_VIDEO_QUOTA_MB` (default 2048). Admins have the same quota; the owner account
    too, unless the setting is changed.
  - `videos.not_mp4` (415): the file does not start with an MP4 `ftyp` box, or the declared
    type is not `video/mp4`. The server reads the first bytes only; it does not decode the
    video.
  - `videos.not_found` (404).
  The codes go in `API_ERROR_CODES`, `error-codes.json` is regenerated, and every locale gets
  `errors.videos.*`.
- **Deleting a game or a user** deletes its rows by cascade, but the database cannot delete
  files. `DELETE /api/games/{id}` and the admin user delete therefore collect the video keys
  first and delete the files after the commit. A CLI command, `cli.py prune-media`, deletes
  files that have no row (left over after a crash), and is safe to run at any time.
- **Proxy limits**: Vite's dev proxy streams the body. A production reverse proxy needs a
  body size limit of at least `FOURDOM_VIDEO_MAX_MB`; the README says so.

### Frontend

- `api/types.ts`: `Video`, `VideoList` (`videos`, `usage`, `quota`). `client.ts`:
  `api.videos.list(gameId)`, `upload(gameId, meta, blob, onProgress, signal)`, `rename`,
  `remove`, `fileUrl(id, download?)`.
- `upload` uses `XMLHttpRequest`, not `fetch`, because only XHR reports upload progress.
  The preview modal shows the upload progress with *Cancel*. If the upload fails (network,
  quota), the recording stays in memory, the error is shown with `errorMessage()`, and the
  user can retry or download it.
- **Videos section** on the Replay tab: the game's saved videos (title, kind, date, length,
  size), each with *Play* (a modal with the `<video>` player), *Download*, *Rename* and
  *Delete* (with `ConfirmDialog`). Under the list: "1.2 GB of 2 GB used".

### Privacy

- Nothing is uploaded until the user presses *Save* (F4.11). *Retake* and closing the preview
  discard the recording on the device.
- The camera starts only on the user's click in the set up view, never on page load. The REC
  indicator is shown all through the recording (cross-cutting requirement).
- A user can delete any of their videos at any time, and deleting a game or an account
  deletes its videos and their files (cross-cutting requirement: "a way for a user to
  delete their recordings").
- Videos are kept until they are deleted. There is no automatic expiry in this version (see
  [decision 9](#decisions)).

## User settings

The last choices are kept, so a teacher does not set up the PIP every time:

- Model: `users.video: JSON | None` (`None` = defaults), in migration `0006_user_video`.
- Schema `VideoSettings` in `schemas/user.py`: `orientation: Literal["landscape", "portrait"]
  = "landscape"`, `title_card: bool = True`, `end_card: bool = True`, `captions: bool =
  False`, `countdown: bool = True`, `pip_shape: Literal["rect", "circle"] = "rect"`,
  `pip_size: Literal["s", "m", "l"] = "m"`, `pip_corner: Literal["tl", "tr", "bl", "br"] =
  "br"`, `camera: bool = True` (false = microphone only); PR 3 adds `pause_mark: bool =
  True`. Device IDs are **not** stored (they
  change per device and browser); they stay in `localStorage`.
- `PATCH /api/auth/me` with `video`, as for `replay`. Tests in `test_api.py`: default `null`,
  a round trip, an unknown corner is rejected, `null` resets.
- Frontend: `User.video` in `types.ts`, `client.ts`, `useVideoSettings()` like
  `useReplaySettings()`, saved after a 500 ms debounce.
- The range is **not** stored: it belongs to one video.

## UI

- **Replay tab**, new section *Video* in the panel: *Export video…* and *Record with
  commentary…*, then the list of saved videos. The buttons are disabled, with the reason as
  help text, when the browser cannot encode, or when the game has no moves. The list works
  in every browser.
- **Export dialog** (`AppModal`): range (two number fields with the scrubber's values, "from
  move 0 to move 28", defaulting to the whole hand), orientation, title card, end card,
  captions, countdown, a small preview of the first frame (drawn by the compositor), the
  estimated length, and *Export*. Then the progress state (F4.4) in the same dialog, then
  the preview with *Save to the game*, *Download* and *Close*.
- **Recording view** (see [Flow](#flow)). On narrow screens the controls go under the canvas,
  as the Replay tab already does.
- Icons from `lucide-react` (`Video`, `Mic`, `Circle`, `Square`, `RotateCcw`, `Download`,
  `Upload`, `Trash2`). Untitled UI base components for toggles, selects and progress bars.

## i18n

New keys in `en.json` and `es-ES.json` under `game.video.*`: section title, the two buttons,
`unsupported`, `noAac`, every dialog label, `estimatedLength`, `progress`, `timeLeft`,
`cancel`, `download`, `retake`, `save`, `uploading`, `uploadFailed`, `retry`,
`discardConfirm`, `cameraDenied`, `micDenied`, `micOnly`, `keepVisible`, `limitReached`,
`rec`, `list.*` (empty, kind, size, usage, rename, delete, deleteConfirm), the card texts
(`titleRange`, `positionAfter`) and the caption template with the thinking legend. Plus
`errors.videos.{too_large,quota_exceeded,not_mp4,not_found}`. Sizes go through `useFormat()`.
The video itself uses the same catalogue, so the file is in the exporter's language (F1.6).
Thinking letters stay untranslated (F1.9).

## Work plan

**PR 0 — spike (throw-away branch, findings go into this doc)**

1. Add `mediabunny`. A test page (dev only) encodes 10 s of canvas frames at 1080p30 to MP4,
   and 10 s of camera + microphone. Fill in the browser table: H.264 and AAC support,
   encode speed, file size at 4 and 6 Mb/s. Play the files on iOS, Android and WhatsApp.
2. Decide from the results: keep the plan, or change the bitrate and the limits.

**PR 1 — plain export, download only**

3. Refactor with no visible change: `flightPose()` out of `Flight`; `rasterise()` and
   `download()` out of `export.ts`; `seatAnchors()`; `describeMove()` and `resultLines()`.
   Tests: `flightPose` at 0, 0.5, 1 and the easing; `describeMove` per move kind.
4. The move range in `planVideo()` + tests (range at 0, at N, `a = b`, the first frame
   shows position `a`, the last shows `b`).
5. `capabilities()`, the compositor and `exportVideo()`. Tests in vitest (jsdom has no
   canvas or WebCodecs, so these test the frame plan: frame count, which position and
   segment each frame shows, card timing, that a hidden seat's flight starts from the middle
   slot, and that captions name a hidden tile only after it lands).
6. Backend `users.video` (migration `0006_user_video`; PR 2 adds `0007_videos`), schema,
   `PATCH /me`, tests;
   `types.ts`, `client.ts`, README.
7. Export dialog, progress, cancel, preview, download; i18n in both locales.
8. A Playwright check in Chromium (not in CI, run by hand): export a 20-move game at 2×, read
   the MP4 back with Mediabunny's `Input`, and check the duration, the frame count, the
   codec and the size.

**PR 2 — server storage and the brand**

9. `Storage` + `LocalStorage`, settings (`FOURDOM_MEDIA_DIR`, `FOURDOM_VIDEO_MAX_MB`,
   `FOURDOM_VIDEO_QUOTA_MB`) in `config.py` and `.env.example`, the compose mount,
   `.gitignore`.
10. `Video` model, migration, schemas, `videos.py` router, error codes, file clean-up on game
    and user delete, `prune-media`. Tests in `test_api.py` with `FOURDOM_MEDIA_DIR` on a
    `tmp_path`: upload and list; download with and without `Range`; 404 for another user's
    video and for an admin it works; too large (declared and real); quota; not MP4; rename;
    delete removes the file; deleting the game and the user removes the files; `prune-media`.
11. Frontend: client with XHR upload, *Save to the game* in the preview, the Videos list with
    play, download, rename, delete and usage; README API table.
11b. The brand: name, mark, favicon, header logo, the video's backdrop, logo and cards.

**PR 3 — commentary, with every playback control**

12. `live.ts`: the shared frame function (out of `frameSpecAt`), `liveFrameSpec()` with pause,
    reveal and the cross-fade; the compositor's cache of 12 with idle prefetch; the pause
    mark and the PIP layer. Tests: a live frame equals the plain-export frame at the same
    replay time; after a jump back, the base picture is the earlier position's; a hidden
    hand's flight still starts from the middle slot after a step back; the caption never
    names a tile before it leaves the hand, also after jumps; the range is the lowest and
    highest positions shown.
13. Recording view in the Replay tab: permissions, device pickers, mic meter, PIP placement
    with drag and snap, quota, the one-second test recording, the camera's first frame.
14. `recordCommentary()`: canvas capture + microphone, title and end cards, the 10-minute and
    300 MB limits, visibility warning, wake lock, clean stop of every track. Every transport
    control and key works while recording.
15. Preview with title, retake, save (upload, `kind: "commentary"`) and download; i18n;
    `users.video` gains `pause_mark` (no migration: a JSON column; the schema and its test).
16. Manual checks: a 3-minute recording with camera that plays, pauses, steps back twice,
    scrubs and reveals; one with the microphone only; one with the camera refused; the clap
    test for sync; save, reload, play and download the saved file twice; play it on iOS,
    Android and WhatsApp, and upload one to YouTube (unlisted) to check the picture.

Not in these PRs unless asked: the user guide (a new *Video* page and its `.es.md` twin,
and a mention on the Replay page), screenshots, seed data.

## Acceptance checks

| Criterion | How it is checked |
| --- | --- |
| A 20-move export at 2× plays on iOS, Android and WhatsApp, with no drift | Exact frame timestamps from the offline loop (no audio in a plain export); the Playwright read-back; files played on the three targets |
| Voice in sync with camera and replay for the whole commentary | Camera and table share the canvas; audio and video share the media clock; the clap test at 0, 5 and 10 min |
| Denying the camera still allows a voice-only recording | Manual check; the set up view falls back to *microphone only* |
| A saved video can be downloaded many times | API tests (download twice, `Range`); manual check after a reload |
| Hand visibility applies in the video (F2.4) | Frame-plan test: hidden seats are backs, flight from the middle slot, no early caption |
| Range, speed and thinking time are respected (F4.1, F4.2) | `plan.test.ts`; the read-back duration matches the plan |

## Cover (F4.15–F4.18)

Added on 2026-12-14. A video's first 3 seconds are its **cover**, and the same picture is its
poster in the catalogue (F8.11). The cover takes the title card's place (same length,
`TITLE_SECONDS = 3`, same fade into the first position), so the plan (`plan.ts`) and the live
session (`live.ts`) keep their timing; only what the card shows changes.

### Kinds

| `cover` | What the first 3 s show | Poster |
| --- | --- | --- |
| `generated` (default) | A background photo, darkened, with the author's avatar in a circle (photo, or initials as in `UserAvatar`), the title, the pairs (with their colours), the date, the range when it is not the whole hand, and the logo | The cover |
| `upload` | The author's picture, cropped to the video's frame (16:9 or 9:16) and scaled to fill it, with **only the logo** on top (over a dark gradient at the bottom, so it reads on any picture) | The cover |
| `none` | The table from the first frame: no title card | A still from the video, as today |

Videos saved before covers are `none`.

### Drawing: `domino/video/cover.ts` (new)

- `type Cover = { kind: "upload"; image: ImageBitmap } | { kind: "generated"; background:
  string; avatar: ImageBitmap | null }`, and `drawCover(ctx, size, cover, info, opacity)`.
  `info` is what the title card already uses (title, pairs, date, range) plus the author's
  name and initials.
- `compose.ts`: `drawCard("title")` calls `drawCover` when the options carry a cover. The
  live recording does the same in its title phase. The camera picture is not drawn over the
  cover (it appears with the fade, as it does now with the title card).
- The poster is `drawCover` at full opacity, rendered once to a JPEG of at most 1280 px
  (`poster.ts`); `posterFromVideo` stays for `none`.
- The avatar comes from the profile photo URL (same origin, so the canvas is not tainted);
  without a photo, the initials on the avatar colour.

### Background photos

- 6 to 10 photos of dominoes in `frontend/src/assets/covers/`, **CC0 or public domain** only
  (Wikimedia Commons, Openverse), so no credit is owed inside the video. Each is cropped to a
  square of about 1920 px (covers both orientations), WebP, about 200 kB, and loaded on demand
  (`import.meta.glob` with `eager: false`), never in the main bundle.
- `assets/covers/CREDITS.md` lists each file with its source URL, author and licence; a
  vitest check fails when a file is missing from it.
- The pick is random; the name of the file picked is saved with the video
  (`cover_background`) so the same cover can be drawn again (for example after a change of
  title). *Shuffle* picks another one, never the same twice in a row.

### Set up (export and recording)

- The *Title card* switch becomes a **Cover** choice: *Generated* (a preview thumbnail and
  *Shuffle*), *Upload a picture…* (the cropper from `EditProfileDialog`, its ratio locked to
  the orientation; JPEG, PNG or WebP up to 5 MB), *None*.
- `users.video.title_card` becomes the default cover kind (`generated` when it was on,
  `none` when it was off); an uploaded picture is not remembered between videos.
- The picture stays in the browser until *Save* (F4.11): a plain download uploads nothing.

### Changing the cover of a saved video (F4.18)

The file is made in the browser, so the browser makes the new one too. It **does not encode
the whole video again**: it replaces the head and copies the rest
(`domino/video/rewriteCover.ts`, loaded on demand, with Mediabunny):

1. Download the MP4 (`/api/videos/{id}/file`) and open it (`Input`, `BlobSource`).
2. Find **K**, the first video key frame at or after 3 s (`EncodedPacketSink.getKeyPacket`,
   then `getNextKeyPacket`).
3. Encode a new head with a `VideoEncoder` configured from the track (its codec string, size,
   the usual bitrate): the new cover for [0, 3 s), fading in its last 0.5 s into the frame at
   3 s (decoded once, `VideoSampleSink.getSample(3)`), then the original frames of [3 s, K),
   decoded and encoded again.
4. Compare the head's SPS and PPS with the original's (parsed from both `avcC` boxes). If they
   are the same, write a new MP4: the head's packets, the original video packets from K on,
   copied (`EncodedVideoPacketSource`), and every audio packet, copied
   (`EncodedAudioPacketSource`), with the **original** decoder configs. If they differ, encode
   every video frame again (the fallback; the audio is still copied).
5. Draw the new poster, upload the file (`PUT /api/videos/{id}/file`) and then the poster.

The cut costs at most one key frame interval of re-encoded frames after the cover (2 s; none
for plain exports, which now force a key frame at exactly 3 s). In a commentary the camera
picture is still during the 0.5 s fade (the fade goes over the frame at 3 s). The length, the
frames after K and the sound are unchanged, so the commentary stays in sync. A video saved
with `none` has no 3 s to replace and cannot get a cover later (adding 3 s would shift
everything; left for later).

The plain export (`exportVideo.ts`) asks for a key frame at 3 s when it has a cover
(`source.add(t, d, { keyFrame: true })`), so changing its cover re-encodes the cover only.

### Server

- `videos` gains `cover` (enum `video_cover`: `none`, `generated`, `upload`; server default
  `none`) and `cover_background` (`String(64)`, nullable). Sent with the upload; `VideoOut`
  returns `cover` (and the background, for the owner). Migration via `make revision`.
- `PUT /api/videos/{id}/file?cover=…&cover_background=…` replaces the file. Level `owner` on
  the video (`core/access.py`: its saver, its game's owner, admins), as rename and poster.
  Checks, besides the upload's (`videos.not_mp4`, `videos.too_large`): the video has a cover
  (`videos.no_cover`, 409); the new file's length is within 0.1 s of the old one and its
  frame size is the same (`videos.not_same_video`, 422); the quota counts the **difference**
  in size (`videos.quota_exceeded`). The file is written to a temporary file and renamed over
  the old one. Ratings, publication and the title are kept.
- `poster_jpeg` keeps posters up to 1280 px wide (960 now), so portrait covers stay sharp.
- New error codes go in `API_ERROR_CODES`, `error-codes.json` and every locale.

### Saved videos

- *Change cover* in the video's menu (`SavedVideos`, `VideoPage`), for those who may: the same
  Cover choice (without *None*), a preview, then a progress bar (download, rewrite, upload)
  with *Cancel*. The old file is served until the new one is in place.
- Browsers that cannot encode H.264 do not show *Change cover* (as for export).

### Work plan (cover)

1. Spec and spike (this section, `frontend/spike/cover.*`).
2. `cover.ts` + background photos + set up UI + key frame at 3 s + `cover` and
   `cover_background` on upload (migration). The poster from the cover.
3. *Change cover*: `rewriteCover.ts`, `PUT /videos/{id}/file`, the UI on saved videos.
4. README API table and the user guide, when asked.

## Alternatives considered

- **`MediaRecorder` on the canvas stream.** Simpler, but the output format depends on the
  browser (WebM on Firefox and older Chrome), so it needs a conversion, and it can only
  record in real time: a plain export of a 3-minute replay would take 3 minutes and break if
  the tab were hidden. WebCodecs gives MP4 everywhere it exists, and offline rendering.
- **ffmpeg.wasm.** About 30 MB to download, slow, and its H.264 encoder (x264) is GPL. Not
  needed when WebCodecs is there.
- **Server rendering with ffmpeg** (the other option in the requirements). Reliable MP4 on
  any browser, but the backend would need a second table renderer (or a headless browser in
  the image), CPU per export, and the camera and audio uploaded raw before the user has seen
  the result. Now that the finished MP4 is uploaded anyway, the server only has to store it.
- **Re-encoding uploads on the server** (to check them, to make smaller copies, or to make
  thumbnails). Would need ffmpeg in the image. Not needed for F4. Can be added later if
  storage becomes a cost.
- **Storing videos in Postgres** (`bytea` or large objects). Simple to back up, but it bloats
  the database and its backups, and streaming with `Range` is harder. The requirements ask
  for storage outside Postgres.

## Decisions

Taken on 2026-12-12:

1. **Encoding in the browser** with WebCodecs + Mediabunny (MPL-2.0: file-level copyleft,
   fine as an unmodified npm dependency). The server stores the finished MP4 and does not
   encode.
2. **Videos are saved on the server** (F4.13 becomes a Must), so a recording can be
   downloaded again any number of times. Upload only on *Save*.
3. **Portrait**: the table stays upright at full width, with the info strip and the PIP
   under it, instead of turning the table 90°.
4. **Plain export**, the replay alone with no commentator, has no audio track.
5. **Limit**: 10 minutes or 300 MB for commentary, whichever comes first.
6. **Browsers without H.264 or AAC encoders** are refused, with a message: no Opus fallback
   for now. They can still watch and download saved videos.
7. **Both kinds can be saved**: plain exports and commentary recordings.
8. **Limits**: 2 GB per user (`FOURDOM_VIDEO_QUOTA_MB`) and 300 MB per file
   (`FOURDOM_VIDEO_MAX_MB`) by default.
9. **Retention**: videos are kept until deleted, with no automatic expiry for now.
10. **Who can delete**: the owner of the game and admins, as for the game itself.
11. **Countdown in the video** (left open by F3 decision 4): shown in the info strip, on by
    default, with a switch to hide it.
12. **Settings on the user** (`users.video`), like `users.replay`; devices in `localStorage`.

Taken later on 2026-12-12:

13. **The platform is called Capicúa** (KPQA for short). The logo is on every video, on a
    designed backdrop, so videos can be published on YouTube as they are (see
    [Brand](#brand-capicúa)).
14. **The commentator has every playback control while recording**: play, pause, step back
    and forward, start, end, scrubber, speed and reveal, with their keys. The recording runs
    on while the replay is paused (see [Commentary](#commentary-f47f412)).

Taken on 2026-12-14 (see [Cover](#cover-f415f418)):

15. **A cover replaces the title card** for the first 3 s and is the catalogue poster.
16. **The cover of a saved video can be changed** by replacing the first 3 s of the file in
    the browser; the rest of the video and its sound are copied, not encoded again.
17. **An uploaded cover gets the same overlay as a generated one**: the picture takes the
    photo's place (darkened), with the logo, the author's avatar and name, the title, the
    pairs and the date. (First it had the logo only, then its own layout; changed after
    trying them.)
    A **commentary is recorded without its cover**: the cover is never on screen while
    recording. After Stop, `prependCover` puts it before the recording (3 s, fading into the
    first frame) and moves every packet 3 s later, so nothing said or shown is under the
    cover; the video is 3 s longer. The audio starts at 3 s (an empty edit). A cover that
    cannot be added leaves the recording as it is, saved with no cover.
18. ***No cover* stays** an option; *Generated* is the default.
19. **The author's avatar on public covers** is fine: profiles are public already.

## Implementation notes

### Spike results (PR 0)

Run on 2026-12-12 with Mediabunny 1.66.7 (MPL-2.0), headless in the Playwright image
(Linux, software rendering, fake camera and microphone), with the spike page
`frontend/spike/video.html` and its runner `spike/run.py`. The page uses the real
`DominoTable` and the replay fixture's first game.

| | Chrome 158 (macOS, real camera and mic) | Chrome 159 (Linux) | Firefox 132 (Linux) | Chromium 131 (open source) | WebKit (Playwright, Linux) |
| --- | --- | --- | --- | --- | --- |
| H.264 encode, 1080p and 1080×1920 | Yes (hardware and software) | Yes (software) | Yes | **No** (VP8, VP9, AV1 only) | Page crashed; not Safari, not conclusive |
| AAC encode | **Yes** | **No** | **No** | **No** | — |
| Plain export, 10 s at 1080p30, 4 Mb/s | 1.6 s (6.3× real time), 1.70 MB | 3.7 s (2.7×), 1.06 MB | 5.6 s (1.8×), 0.99 MB | — | — |
| Live canvas + camera + microphone | Works with AAC, 30 fps (after the fix below) | Works (with Opus, for the test only) | Video works at about 18 fps; the microphone source never starts | — | — |
| Table markup + rasterise per position | 2 ms + 37 ms | 80 ms + 106 ms | 28 ms + 96 ms | — | — |
| `MediaStreamTrackProcessor` | Yes | Yes | No (Mediabunny then needs an explicit `frameRate`) | Yes | — |

- **Files**: MP4 with `ftyp`, `moov`, `mdat` in that order (fast start), H.264 High, level
  4.0, exactly 30 fps, exact durations (10.000 s for 300 frames). `ffmpeg` decodes them with no
  error. Chrome writes full-range colour (`yuvj420p`), Firefox limited range (`yuv420p`).
  Check the Chrome files on iOS and in WhatsApp; if colours shift, set the video colour space
  to limited range.
- **Size**: the software encoder on Linux used about 0.85 Mb/s for a plain export and
  1.2 Mb/s with a camera picture, whatever the ceiling. The hardware encoder on macOS follows
  the ceiling more closely: 1.4 Mb/s at 4 Mb/s and 1.6 Mb/s at 6 Mb/s, so about 10 MB a minute
  at 4 Mb/s. The spike's test frames change every 0.5 s, more often than a real replay, so these
  are upper estimates. A 10-minute lesson stays around 100 MB. See
  [Encoding](#encoding-what-the-browsers-can-do).
- **20 fps on macOS.** The first macOS recording with the microphone came out at 20 fps
  (160 frames in 8 s), while the one without the microphone that followed was at 30 fps.
  The first run started before the camera's first frame (`camReady: 0`), and the 120 Hz
  screen made the loop draw 120 times a second. The spike now waits for the camera's first
  frame, draws at 30 fps, and records four times in a row (with audio, without, with audio
  again, and with `latencyMode: "realtime"`), with a one-line summary per run. All four runs
  are at 30 fps (240 frames in 8 s) on macOS and on Linux, with and without audio, so the
  microphone was not the cause: the camera warm-up (350–420 ms here) and drawing at 120 Hz
  were. **In the product**, the set up view waits for the camera's first frame
  (`requestVideoFrameCallback`) before *Record* is enabled, and the draw loop is limited to
  30 fps.
- **Sync**: a 60 s live recording in Chrome had a video track of 59.967 s (1,799 frames) and
  an audio track of 59.994 s, both starting at 0 (audio at −6.5 ms). The difference is less
  than one frame and does not grow. The clap test on a real device is still in PR 3.
- **Drawing cost**: making the table markup takes 30 to 80 ms per position (React development
  build) and rasterising it to a 1440 px bitmap about 100 ms. Painting a frame from cached
  bitmaps takes 0.1 ms in Chrome and 7 to 10 ms in Firefox.
- **Audio start**: on macOS the audio track's first sample is 44–77 ms before the first video
  frame. Both come from the same capture clock and players line them up by timestamp, so this
  is when each track started, not an offset between them. The clap test in PR 3 confirms it.
- **Consequences for the plan**: AAC is missing on Linux desktops, so commentary is refused
  there (decision 6), and the set up view runs a one-second test recording. The bitrate
  ceiling is 4 Mb/s. Bitmaps for a live recording are made before *Record*. The export
  speed estimate is 13 to 20 s for a 35 s video, not "a few seconds".

Still to run on real devices before PR 3 (open `/spike/video.html` on the dev server over
HTTPS, press *Run all*, and keep the JSON and the files):

- [x] Chrome on macOS: H.264 (hardware) and AAC; live recording at 30 fps with and without
  audio.
- [ ] Chrome on Windows (expected: H.264 and AAC through the system encoders).
- [ ] Safari on macOS, Safari on iPhone.
- [ ] Chrome on Android.
- [ ] Play the exported and recorded files on iOS, Android and in WhatsApp.

If AAC turns out to be missing on Safari or Android too, decision 6 has to be revisited
(Opus in MP4, or encoding audio on the server).

### PR 1: plain export

Added on 2026-12-12, where the code differs from the plan above or adds to it:

- **Frame plan**: `frameSpecAt()` turns a time in the video into a `FrameSpec` (card, table
  picture, flight, countdown, caption) with no canvas, so `plan.test.ts` checks every rule
  (range, cards, hold, hidden-hand slot, caption timing) in Node. A table picture is keyed by
  position and overlay (`think`, `move` without the flying tile, `pass`, `rest`): about two
  per move, rasterised when first needed and kept in a cache of six.
- **Shared with the Replay tab**: `geometry.ts` (hands and labels, taken out of `Table.tsx`),
  `flight.ts` (`flightPose()` with the same cubic-bezier as the Web Animation), and
  `describe.ts` (`describeMove()`, `resultText()`, used by `ReplayPanel` and `ResultSummary`).
  `ReplayOverlay` gains `hidden`, a placed tile the table leaves out with its thinking mark.
- **No `sliceTimeline()`**: the range is a clock interval on the full timeline, so positions
  and move indexes stay those of the game.
- **The flying tile** is drawn without its move-number badge; the badge appears when it lands.
- **Loading**: `exportVideo.ts` (with `react-dom/server`) and Mediabunny are dynamic imports,
  so the main bundle does not grow (production build: a 211 kB chunk for the export and the
  Mediabunny chunk, both loaded only when the dialog is used).
- **Measured** in Chrome 159 on Linux (software H.264, in a container): a 55 s landscape
  video (27 moves at 2×, south's view, captions, both cards) took 27 s to make, 3.7 MB; a 24 s
  portrait video of moves 5–12 took 8 s, 1.5 MB. Both are H.264 High, 30 fps, with exact
  frame counts. The title card skips the date when a game has none (the replay fixture).
- **Checks run by hand** (dev only, not in CI): `frontend/spike/export.html` with
  `spike/run_export.py` exports the fixture game in Chrome; `spike/run_ui.py` drives the
  dialog on a throw-away demo stack. The countdown track and the N disc use the theme's text
  colour, so they show on the *paper* theme too.

### PR 2: server storage and the brand

Added on 2026-12-12, where the code differs from the plan above or adds to it:

- **Upload as the raw body**, not multipart: `POST /api/games/{id}/videos` streams the request
  body to a temporary file next to its final place and stops as soon as it passes the limit
  (the size limit, or the room left in the quota, whichever is smaller), so a too-large
  upload is never stored. A declared `Content-Length` over the limit is refused before
  reading. The metadata is in the query string (a Pydantic model as query parameters).
- **What the server reads from the file** (`core/mp4.py`, no decoding): the file must start
  with `ftyp` and have a `moov` box with `mvhd` and a video track; duration, width, height and
  whether there is a sound track come from there, not from the browser. Mediabunny writes
  `moov` first (fast start), but the reader finds it anywhere.
- **Files**: `videos/<owner_id>/<video_id>.mp4` under `FOURDOM_MEDIA_DIR` (default `media/`
  at the top of the checkout, git-ignored; in the compose stack it is inside the bind mount,
  so no extra volume is needed). `api/media.py` deletes the rows of a game's or a user's
  videos explicitly (SQLite does not cascade) and their files after the commit.
  `cli.py prune-media [--dry-run]` deletes files without a row that are more than an hour
  old, so an upload in progress is never touched.
- **Who counts what**: `usage` is the bytes of the videos the caller saved; an admin who
  saves a video to someone else's game uses their own quota.
- **The file** is served with `Content-Disposition: inline` and a file name from the title
  (`attachment` with `?download=1`), `Accept-Ranges: bytes` and `206` answers.
- **Frontend**: `api.videos` (`upload` with `XMLHttpRequest` for the progress), the export
  dialog's *Save to the game* (title, progress, cancel back to the preview, errors shown in
  the dialog), and `SavedVideos` under the Video section of the Replay tab (play in a dialog,
  download, rename, delete, "2 MB of 2 GB used"). Sizes use `useFormat().size` (1 MB =
  1024² bytes, as the server counts).
- **Brand**: see [Brand](#brand-capicúa). The page title and the header say Capicúa; the
  favicon is the logo's icon.
- **Checked** on a throw-away stack in Chrome: export moves 0–6 of a demo game, save it with a
  title (2.1 MB, 28.1 s, 1920×1080, no sound, read back by the server), see it in the list,
  play it in the dialog, download it (`opening-explained.mp4`), rename it, delete it; the file
  is gone from the media directory afterwards.

### PR 3: commentary

Added on 2026-12-12, where the code differs from the plan above or adds to it:

- **One frame function**: `tableSpec()` (plan.ts) is what the table shows at a replay time;
  `frameSpecAt()` (plain export) and `liveFrameSpec()` (live.ts) both call it, and a test
  checks that they give the same frame at every segment start, middle and end. A reveal is a
  table picture of its own (`Base.faceUp`), so it is cached apart and cross-fades.
- **`LiveSession`** (live.ts, pure) runs one take on the media clock: the title card for 3 s
  after *Record*, the replay, the end card for 3 s after *Stop*, the range (lowest and highest
  positions shown, not counting what a fully opaque card hides), what the end card names (the
  last position shown), and the limits: 10 minutes with the end card, or 4 MB short of the
  byte limit, which is the smallest of 300 MB, the server's file limit and the room left in
  the quota.
- **The recording view** (`CommentaryStudio.tsx`, loaded with `React.lazy`, a 23 kB chunk)
  replaces the table while it is open; the other tabs are disabled meanwhile, so the replay
  panel and its keys stay on screen. The draw loop paints the frame on an off-screen canvas,
  copies it to the visible one, fades from the previous frame after a jump, then draws the
  camera picture. While a new table picture is made (40 to 200 ms) the last frame stays, with
  the camera still moving. A cache of 12 pictures is filled with the positions around the
  current one (the next two and the previous one, each at rest and in flight) whenever nothing
  else is being made.
- **Keys**: the replay keys work while recording. After *Record* the focus goes to the view,
  so space plays and pauses instead of pressing a button. *Stop* stops at once with the mouse
  or a touch; from the keyboard or a screen reader it asks first, so no key alone ends a
  lesson.
- **Set up**: camera and microphone (or microphone only), device pickers (ids in
  `localStorage`), a level meter, PIP shape, size and corner (a select, or drag the picture on
  the preview: it snaps to the nearest corner), format, cards, captions, countdown and
  `pause_mark` (new in `users.video`, on by default), the space left and how long a
  recording fits in it. *Record* waits for the camera's first frame and a one-second test
  recording in which both tracks produced packets.
- **Camera refused or missing**: the view says so and goes on with the microphone only; the
  file is saved with `has_camera: false`. The microphone refused: no recording, with the
  reason.
- **Preview** (`RecordingPreview.tsx`): the file, its size and length, the title (default
  "*game* · commentary"), *Save to the game* (`kind: "commentary"`), *Download a copy*,
  *Record again*, and *Discard*, which asks first. Leaving the page while recording or with an
  unsaved recording asks the browser to confirm.
- **Checked** on a throw-away stack in Chrome 159 on Linux, with the fake camera and
  microphone. Chrome on Linux has no AAC encoder, so the check rewrote `"aac"` to `"opus"` in
  the two video modules on their way to the page (the product is unchanged). A 25 s landscape
  take from move 3: countdown, title card, play, pause (pause mark in the file), step back
  twice, step forward, scrub to 15, speed 2×, play, *End*, a keyboard *Stop* that asked and
  was cancelled, then *Stop*, end card with the result, preview, save: 2.9 MB, 1920×1080, sound
  and camera, range 3–28; frames from the file show no REC mark. A portrait take with the
  camera refused: microphone only, 1080×1920, `has_camera: false`, range 10–11.
- **Still to do on real devices** (step 16): AAC on Chrome for Windows and macOS, Safari and
  Android; the clap test for sync at 0, 5 and 10 minutes; a 10-minute take to see the limit
  stop it; the files on iOS, Android, WhatsApp and YouTube.

### Spike results: changing a cover (F4.18)

Run on 2026-12-14 with Mediabunny 1.66.7, headless in the Playwright image (Linux), with the
spike page `frontend/spike/cover.html` and its runner `spike/run_cover.py`, in Chrome 159
(stable channel) and Firefox 132. Sources: synthetic 10 s videos (1920×1080, key frames every
2 s, with an Opus tone, since Linux has no AAC encoder; and with a forced key frame at 3 s),
an 8 s portrait one, and a real 55 s plain export of the fixture game. Each was rewritten in
two modes: **head** (new cover, copy from K) and **full** (every frame encoded again).

| | Chrome | Firefox |
| --- | --- | --- |
| Head rewrite, 10 s source | 1.6–1.8 s | 3.0–3.6 s |
| Head rewrite, 55 s export (K = 4 s, 30 frames re-encoded) | 2.2 s | 4.3 s |
| Full rewrite, 55 s export | 19.5 s | 39.6 s |
| Head's `avcC` equal to the original's | Yes, byte for byte | No: Firefox repeats each parameter set's header byte; the SPS and PPS are the same once that is removed |
| `ffmpeg -v error` decode of every output | No errors | No errors (with the original's decoder config, see below) |
| Frames and duration | Same as the source | Same as the source |
| Video packets from K, audio packets | Same MD5 as the source | Same MD5 as the source |

- **Firefox's `avcC`**: the description `VideoEncoder` hands out in Firefox 132 is malformed
  (reserved bits clear, the NAL header byte doubled). Written as is, `ffmpeg` reports
  `sps_id 1 out of range` (even in the full mode). Mediabunny's own `CanvasSource` writes a
  correct one, so this only affects a `VideoEncoder` used directly. The rewrite therefore
  compares the parsed SPS and PPS (dropping a doubled header byte) and writes the **original
  file's** decoder config when they match. The full re-encode is kept as the fallback when
  they do not; it was not needed in any run.
- **Frames around the cut** (1.0, 2.8, 3.5 and 5.0 s): the new cover, the cover fading into
  the frame at 3 s, then the original video, with no visible jump at K.
- **Speed**: the head rewrite costs about 3 s of encoding whatever the video's length (plus
  reading and writing the file); the full one about a third (Chrome) to two thirds (Firefox)
  of the video's length. For a 10-minute lesson that is the difference between a few seconds
  and several minutes.
- **Still to check** before step 3 ships: AAC audio copied in a real commentary (Chrome on
  macOS or Windows), Safari, and the rewritten files on iOS, Android and WhatsApp.

### Cover, step 2: covers on new videos

Added on 2026-12-14, where the code differs from the plan above or adds to it:

- **Photos**: five, not six to ten. Wikimedia Commons has few CC0 or public-domain photos
  of dominoes without identifiable people at events; more can be added to
  `assets/covers/` at any time (name them in lower case with dashes, never rename one).
  Openverse now needs an API key, so the search used the Commons API.
- **`users.video.title_card`** stays a boolean: on means a new video starts with a
  generated cover, off with none. Picking *None* or a cover in the set up updates it.
- **Poster**: no new code. The poster is still the frame at 1 s, which is the cover alone
  when there is one; posters are now up to 1280 px wide (server and browser).
- **Preview**: the cover picker draws the video's first frame (`drawStill` at 0 s in the
  export, `drawCoverStill` in the recording view). *Export* and *Record* wait until the
  cover's pictures are loaded; *Your picture* without a picture keeps them disabled.
- **Cropper**: `utils/crop.ts` takes an aspect (1 for profile photos), and the cropper is a
  shared component (`ImageCropper.tsx`). A cover picture is cropped to the frame's size
  (1920×1080 or 1080×1920) and cropped again when the format changes.
- **Key frame**: the plain export asks for one at the end of the cover; a check export had
  key frames at 0, 2, **3**, 4, 6 … s.
- **Checked** with `frontend/spike/cover-check.html` (`run_cover_check.py`) in Chrome 159:
  each kind of cover in both formats, with a photo, with initials, with a missing
  background (the felt instead), and the fade at 2.8 s.

### Cover, step 3: changing the cover of a saved video

Added on 2026-12-15, where the code differs from the plan above or adds to it:

- **Who**: the video's owners (`Access.owner`: whoever saved it, its game's owner, admins).
  The poster endpoint now takes the same level, since a new cover brings a new poster; it
  used to be the saver only.
- **The fallback** (the encoder's SPS and PPS differ from the file's, or no key frame after
  3 s) encodes every frame from K on with the same encoder and writes them as they come; its
  decoder config is a clean `avcC` rebuilt from the encoder's parameter sets, so Firefox's
  malformed one never reaches a file. Not needed in any run so far.
- **Caching**: a new cover is a new file at the same path. Players ask for
  `/api/videos/{id}/file?v=<size>` and `poster_url` ends in `?v=<size>`, so no page keeps
  the old file or picture.
- **The game** is loaded by the dialog (the cover's text needs its title and players), so
  *Change cover* is offered on the video page only when the caller may open the game.
- **Checked** with `frontend/spike/rewrite-check.html` (`run_rewrite_check.py`): plain
  exports (landscape, portrait) and a 12 s video with sound and key frames every 2 s, in
  Chrome 159 and Firefox 132. All used the fast path; nothing was re-encoded after 3 s in the
  exports, 30 frames (3 s to the key frame at 4 s) in Firefox's video with sound. Every file
  decodes with no error, with the source's length and frame count, and the video packets from
  K and all the audio packets have the source's MD5.
