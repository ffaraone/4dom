# AGENTS.md

Guidance for AI coding agents (Claude Code, Codex, Copilot, …) working in this repository.
Human-oriented docs: [`README.md`](README.md) (developers) and [`docs/`](docs/) (end users,
MkDocs).

## What this project is

The public name is **Capicúa** (KPQA); `4dom` is the code name. Visible text uses `BRAND` from
`frontend/src/brand/brand.ts`, never a literal.

**4dom** is a web app for *learning* international domino for pairs (double-six, 4 players,
7 tiles each). A user records a hand: player names, each player's tiles, who opens, and every
move (tile + end, or pass) with the player's **thinking time** (`N`/`S`/`M`/`L`), until the hand
ends (domino or blocked). The app validates every move, renders the table as SVG and exports
it as SVG/PNG.

- Accounts are **created by admins only**. There is no self sign-up. Login is by social auth
  (**Google** is the primary target; GitHub is also implemented) or password. A social login
  succeeds only for an existing, active account with the same e-mail.
- Account roles: `user`, `admin` (moderator: sees everything, deletes and unpublishes games
  and videos, reviews video publication requests, blocks users but not admins; never edits a game), plus the **owner**
  flag (the bootstrap admin from `.env`; the only one who can create/delete accounts and
  change roles). Not to be confused with a game's **owner** (its creator), see
  [`specs/access-policy.md`](specs/access-policy.md).

## Repository map

| Path                          | Contents                                                                 |
| ----------------------------- | ------------------------------------------------------------------------ |
| `backend/app/domino/`         | **Pure** rules engine (`tiles.py`, `engine.py`). No I/O, no DB           |
| `backend/app/api/`            | FastAPI routers: `auth.py`, `admin.py`, `games.py`, `videos.py` (saved videos), `archives.py` (export a game to a ZIP file, import one), `picks.py` (Capicúa Picks), `shares.py` (sharing a game), `explore.py` (published games and videos), `users.py` (user directory, profiles, profile photos), `media.py` (file clean-up), `deps.py` (auth deps) |
| `backend/app/models/`         | SQLAlchemy 2 models: `User`, `OAuthAccount`, `Game`, `GameShare` (an edit share makes a co-author), `Video`, `GameRating`, `VideoRating`; `Audience` (`private`/`public`, `audience.py`) |
| `backend/app/schemas/`        | Pydantic request/response models                                         |
| `backend/app/core/`           | `config.py` (settings, `FOURDOM_` prefix), `security.py` (bcrypt, JWT), `access.py` (who may see or change a game or video), `search.py` (accent-free search text), `images.py` (profile photos re-encoded with Pillow), `storage.py` (files in `FOURDOM_MEDIA_DIR`), `countries.py` (profile countries), `markdown.py` (description excerpts), `ratings.py` (averages, user ratings, *Best rated* order), `mp4.py` (reads an MP4's header), `archive.py` (the ZIP format of an exported game and its checks), `geoip.py` (last login: client IP and its place from a local DB-IP Lite file, `make geoip`) |
| `backend/app/bootstrap.py`    | creates the owner admin on first start                                   |
| `backend/app/cli.py`          | Typer CLI (`create-user`)                                                |
| `backend/alembic/versions/`   | migrations (`0001_initial`, `0002_username_owner`, …)                    |
| `backend/tests/`              | `test_engine.py` (pure), `test_api.py` (httpx ASGI client)               |
| `frontend/src/pages/`         | `LoginPage`, `GamesPage`, `GamePage` (setup/play/display tabs), `PeoplePage`, `ProfilePage`, `ExplorePage` (also the published lists of a profile), `VideoPage`, `AdminPage` |
| `frontend/src/components/`    | `Tile.tsx`, `Table.tsx` (SVG scene), `HandEditor.tsx`, `AppModal.tsx` (modals, confirm), `PageHeader.tsx`, `Notice.tsx`, `Logo.tsx`, `ShareDialog.tsx`, `UserAvatar.tsx` (photo or initials), `EditProfileDialog.tsx` (with the photo cropper), `VideoExportDialog.tsx`, `SavedVideos.tsx`, `CommentaryStudio.tsx` (recording a commentary, loaded on demand), `RecordingPreview.tsx`, `ContentCards.tsx` (game and video cards, *Public* badge), `PickSeal.tsx` (the Capicúa Pick seal and badge), `PublishDialog.tsx`, `CountryFlag.tsx` + `CountrySelect.tsx`, `StarRating.tsx` (stars to read and to give), `GameAbout.tsx` (a game's authors, rating and description) with `MarkdownEditor.tsx` and `MarkdownView.tsx` (loaded on demand; never renders raw HTML or images) |
| `frontend/src/brand/`         | The public name **Capicúa** (KPQA): `brand.ts` and the logo files (`capicua-logo.svg`, `capicua-logo-on-felt.svg`, `capicua-icon.svg`, and the Pick seal `capicua-pick.svg`); `public/favicon.svg` is a copy of the icon (kept equal by a test) |
| `frontend/src/components/{base,application,foundations}/` | Untitled UI React components, copied into the repo (see **UI kit**) |
| `frontend/src/providers/`     | `theme-provider.tsx` (light/dark/system), `router-provider.tsx` (React Aria links → React Router) |
| `frontend/src/domino/`        | `layout.ts` (line geometry, bends), `geometry.ts` (hands and labels on the table), `flight.ts` (a tile's path to the line), `describe.ts` (moves and results in words), `export.ts` (SVG/PNG), `visibility.ts` (face-up hands), `timeline.ts` (table after *n* moves), `playback.ts` + `useReplayClock.ts` (replay timing) |
| `frontend/src/domino/video/`  | Video (F4): `plan.ts` (what each frame shows, pure), `live.ts` (the same for a live commentary: cards, pause mark, range, PIP place; pure), `compose.ts` (draws frames on a canvas), `exportVideo.ts` (MP4 through WebCodecs + Mediabunny, loaded on demand), `recordCommentary.ts` (canvas + microphone to MP4), `poster.ts` (a saved video's picture), `capabilities.ts`, `settings.ts` |
| `frontend/src/i18n/`          | i18next setup, `locales/en.json` + `es-ES.json`, `errors.ts` (code → text), generated `error-codes.json` and `countries.json`, `countries.ts` (names from `Intl`) |
| `frontend/src/api/`           | typed fetch client and API types: keep in sync with backend schemas     |
| `docs/`                       | MkDocs Material user guide + `docs/screenshots/`                         |
| `specs/`                      | product specs: `feature-requirements.md` (planned features F1–F8, IDs used in issues), `access-policy.md` (**who may do what** with games and videos; wins over older specs), `design/` (one design doc per feature, e.g. `F1-i18n.md`) |

## Core domain invariants (do not break)

- **Seats** `0..3` = south, east, north, west. Play is **counter-clockwise**:
  `next_seat = (seat + 1) % 4`. Partners: `(seat + 2) % 4`. Pair = `seat % 2`.
- **Tiles** are normalised as `(high, low)` everywhere (`tiles.normalize`). Input parsing
  accepts `"6-4"`, `"6|4"`, `"64"`, `[6, 4]`.
- **End 0** grows towards the opener's partner (the opening non-double's high pip). **End 1**
  grows towards the opener. The renderer depends on this.
- **Game state is never stored.** `Game` persists `hands`, `first_seat`, `rules`, `moves`,
  `layout` (JSON columns). The state is rebuilt by `engine.replay()` on every read
  (`games.to_out`). New derived data belongs in `state_to_dict`, not in a column.
- Every move is validated by replaying **all** moves plus the new one. Keep moves
  append-only. Editing a past move is allowed only for `thinking`, which does not affect
  legality.
- `hands`, `first_seat` and `rules` are immutable while `moves` is non-empty (HTTP 409). The UI
  also locks player names in the same situation.
- Thinking levels are exactly `("N", "S", "M", "L")`, defined in both `engine.py`
  (`THINKING_LEVELS`) and `schemas/game.py` (`Thinking`) and mirrored in `frontend/src/api/types.ts`.
  Change all three together. The letters are **never translated**; only their legend is.
- Mutating a JSON column in place needs `flag_modified(game, "<col>")`, or assign a new list.
- **Roles and permissions** are defined in [`specs/access-policy.md`](specs/access-policy.md);
  read it before touching anything access-related, and keep code, UI and that file in step.
  In short:
  - The **owner** is the user who created the game. Only the owner shares it, publishes it
    and requests the publication of its videos; the owner (or an admin) unpublishes it,
    deletes it and deletes its videos.
  - An **editor** (edit share) changes everything else: setup, moves, title, description,
    display, recording and changing videos. **Every editor is a co-author**: there is no
    separate co-author flag; a game's authors are its owner plus its editors.
  - A **viewer** (view share, anyone when the game is public, any admin always) only
    watches: replay controls (play/pause, step, start/end) and downloads. Nothing they do is
    saved.
  - Publishing a game makes every user a viewer, never an editor.
  - A game has many videos, each with its own audience. A private video is visible only to
    the game's owner, editors and viewers **with a share**, and to admins (a public game does
    not open it); a public video is visible to everyone, even if its game is private.
  - A video's authors are its game's authors (owner and editors).
  - Publishing a game is always immediate: games are **never** reviewed.
    Publishing a **video** is a request by the game's owner (who may withdraw it) that an
    **admin** accepts (public) or rejects with a reason; the owner gets an in-app
    notification (e-mail later). Changing a public or
    pending video sends it back to review. Unpublishing never needs review.
  - Only public games and videos can be rated, and never by their authors.
  - **Capicúa Picks**: any admin picks a public game or video (their own too) and takes picks
    back; the seal shows only while the item is public; Explore shows the 4 best rated picks
    on top. "Capicúa Pick" is never translated. Strings name the platform with `{{brand}}`
    (an i18next default variable).
  - **Admins see everything and moderate, they never edit**: they delete and unpublish
    games, unpublish and delete videos, review video publication requests and block users (not
    other admins). They never change a game's setup, moves, title, description, display,
    shares or videos.
  - A **blocked** user's games and their videos are hidden from everyone but admins.
  - **Import and export** of games (a ZIP file with the game and its videos) are switched on
    per user by an admin (`can_import_export`; admins always have them). The game's owner
    exports it and any admin exports any game; an import is a new private game of the
    importer's, with nothing public.
  - Every login stores `last_login_at`, the client IP and an approximate location from a
    **local** GeoIP database (DB-IP Lite; never an online lookup). Only the last login is
    kept, and only admins see it (never the user themselves, profiles or public endpoints).
  - Points still open are listed in the spec; do not decide them silently.
- Authorization of games and videos goes through `core/access.py` only (`get_game`,
  `get_video` with the level needed: `view`, `edit` or `owner`). A user sees their own games,
  games shared with them (`game_shares`), public games and videos (`audience`, view only) and,
  as admin, everything read-only; routers pass `moderation=True` where an admin may act
  anyway (deleting, unpublishing). Who may rate (public items, never their authors) is decided there too. No access answers **404**
  (not 403); too little access answers 403 (`games.read_only`, `games.owner_only`). Do not
  check `owner_id` in routers. Account actions reserved to the bootstrap admin use the
  `CurrentOwner` dependency.

## Commands

Everything runs in the dev image via docker compose (see `Makefile`). Inside the devcontainer,
run the tools directly.

```bash
# from the host
make up            # db + api + frontend on http://localhost:5173
make start / stop  # the same stack in the background / stop it
make test          # backend: ruff check, ruff format --check, pytest (Postgres) · frontend: prettier + eslint, tsc, vitest
make format        # ruff --fix + ruff format
make bandit        # security lint
make seed          # demo data (stack must be up)
make sample        # richer sample data (stack must be up); args="--reset --lang es-ES"
make sample-media  # its DiceBear profile photos and commented videos (Kokoro voice), via the running Vite
make docs-build    # mkdocs build --strict
make screenshots   # docs/screenshots (en + es) on a throw-away stack

# inside the devcontainer / without docker
cd backend  && uv run pytest                    # SQLite in memory by default
cd backend  && uv run ruff check . && uv run ruff format --check .
cd frontend && npm run lint && npm run typecheck && npm test -- --run
cd frontend && npm run format                   # prettier --write src
```

Pre-commit hooks: `prek install` once (`.pre-commit-config.yaml`: ruff, prettier, basic
hygiene).

On the maintainer's Linux host, `node`, `npx` and `uv` are not installed: run the tools inside
the containers (`docker compose exec -T frontend …`, `docker compose exec -T -w /app/backend app
uv run …`). The GitHub CLI is installed with Homebrew and may not be on the `PATH`: use
`/home/linuxbrew/.linuxbrew/bin/gh` (already logged in) to open pull requests.

## Conventions

- **Python**: 3.12, ruff (line length 100, rules `E F I UP B SIM`), type hints everywhere,
  async SQLAlchemy sessions (`DB` dependency). Raise `ApiError(status, "<area>.<code>",
  "short lower-case message", **params)` (`core/errors.py`), not a bare `HTTPException`. Raise
  `DominoError("domino.<code>", message, **params)` from the engine and turn it into HTTP with
  `domino_error()`. A new code goes in `API_ERROR_CODES` / `DOMINO_ERROR_CODES`, then run
  `uv run python scripts/export_error_codes.py` and add `errors.<code>` to **every** locale
  (`test_errors.py` and `catalogue.test.ts` fail otherwise). Params carry data (seat numbers,
  tiles as lists), never English words.
  The profile countries live in `core/countries.py`; after changing them run
  `uv run python scripts/export_countries.py` (`test_profiles.py` checks the copy).
- **TypeScript**: strict `tsc`, prettier (`frontend/.prettierrc`, with the Tailwind class
  sorter), function components and hooks.
- **UI kit**: [Untitled UI React](https://www.untitledui.com/react) (MIT, built on React Aria
  and Tailwind CSS v4). Its components are *copied* into `src/components/{base,application,
  foundations}/` and are ours to edit; they import each other as `@/…`. Add one with
  `npx untitledui@latest add <name>` (or copy it from the starter kit), then point its icons at
  `lucide-react`, run `npm run format`, and pass every visible label from `t()`.
  Icons: **Lucide** (`lucide-react`, ISC) only. Do not use `@untitledui/icons`: its licence is
  not open source. Style with Tailwind classes and the theme's semantic tokens
  (`bg-primary`, `text-tertiary`, `ring-secondary`, `bg-brand-solid`…, see `src/styles/theme.css`;
  the brand scale is the table's felt green), never raw colours, so light and dark mode both
  work. The few app-specific CSS classes (hand editor, thinking picker, replay timeline) live
  in `src/styles.css` and use the same tokens. The SVG table keeps its own colours.
- **Dark mode**: `.dark-mode` on `<html>`, set by `ThemeProvider` from the user's choice
  (light, dark or system, in `localStorage`, following the OS live) and before the first paint
  by the inline script in `index.html`. Keep both in step.
- **Creating things** (games, accounts) and confirmations happen in small modals
  (`AppModal`, `ConfirmDialog`), not inline forms, `prompt()` or `confirm()`.
- **UI text**: every visible string comes from `t()` (react-i18next), with the key in
  `en.json` **and** `es-ES.json` (same keys, placeholders and `<tags>`, checked by
  `catalogue.test.ts`). ESLint (`eslint-plugin-i18next`) rejects literal text in JSX and in
  `title`/`placeholder`/`aria-label`/`alt`. Plurals use `_one`/`_other`; dates and numbers use
  `useFormat()`. Keep errors as objects in state and render them with `errorMessage()`.
- **Schema changes**: edit the model, then `make revision m="..."`. Review the autogenerated
  file (SQLite tests use `create_all`, Postgres uses Alembic, so both must work). Never edit an
  applied migration.
- **API changes**: update `schemas/`, `frontend/src/api/types.ts` + `client.ts`, the API table
  in `README.md`, and the user guide if behaviour visible to users changes (only when requested, see **Docs**).
- **Tests**: engine rules go in `test_engine.py` (pure, fast). Endpoints go in `test_api.py`
  through the `client` / `admin_client` fixtures. Geometry goes in `frontend/src/domino/layout.test.ts`.
  The replay timeline is checked against the engine through `frontend/src/domino/replay-fixture.json`:
  after an engine or `state_to_dict` change, run `uv run python scripts/export_replay_fixture.py`.
  Add a test with every bug fix.
- **Settings**: new settings go in `core/config.py` with the `FOURDOM_` prefix and in `.env.example`.
  Never commit `.env` or secrets.
- **Docs**: change `docs/` (the user guide) and `docs/screenshots/` **only when the user
  explicitly asks**, normally once a feature is ready. Until then, do not edit the guide, do
  not run `make screenshots`, and do not change the seed data just for screenshots. Mention
  in your summary which pages will need an update. When asked, keep `mkdocs build --strict`
  green. Each page has a Spanish twin (`page.es.md`, mkdocs-static-i18n); update both.
  Screenshots live in `docs/screenshots/` (English) and `docs/screenshots/es/` and are made by
  `make screenshots` from the `make seed` demo data.

## Gotchas

- `docker-compose.screenshots.yaml` (the throw-away stack) mounts the repository but keeps
  its media in a tmpfs. Never point it at `./media`, and never prune or delete files there
  from a throw-away database: they are the dev stack's files.
- `scripts/seed_sample.py` (`make sample`) loads `@sample.example` users and their content
  through the API; a second run stops, `--reset` deletes them first. `seed_demo.py` stays as
  it is for the screenshots.
- `make sample-media` (`scripts/make_sample_media.py`) draws the commented sample videos with
  the app's own compositor through `frontend/scripts/sample-videos/` and writes them to
  `backend/scripts/sample/videos/` (git-ignored); `make sample` uploads them when present. The
  hands and comments are in `backend/scripts/sample/commented.json`: keep every comment true
  to the moves (they are checked by the engine when seeded, the words are not).
- Only port 5173 is published. Vite proxies `/api` to the backend, so `FOURDOM_BACKEND_URL`
  (used to build OAuth callback URLs) is normally the **frontend** URL.
- OAuth providers are registered at import time of `app/api/auth.py`, only when both client id
  and secret are set. Tests run without them.
- `tests/conftest.py` sets `FOURDOM_*` env vars **before** importing the app. Keep imports
  after that block (`# noqa: E402`).
- `app_test` runs pytest against a throw-away Postgres (`FOURDOM_TEST_DATABASE_URL`). Plain
  `uv run pytest` uses SQLite. JSON and enum behaviour can differ, so run `make test` before
  submitting.
- Deleting a user cascades to their games (`ondelete="CASCADE"`).
- Saved videos and profile photos are files: the database cascades their rows, but deleting a
  game, a user or a video must also delete the files (`api/media.py`: collect the keys before the commit, delete
  the files after it). Tests point `media_dir` at a `tmp_path` with the
  `media` fixture (`tests/conftest.py`). Shared test helpers (`deal`, a cast of users and
  `login`) live in `tests/helpers.py`; the `people` fixture gives four users and a shared game.

## Working agreements

- Keep changes focused. Do not reformat unrelated files.
- Do not commit, push or open PRs unless the user asks.
- Never commit `.env`, `pg_data/`, `site/`, `node_modules/` or agent session transcripts
  (`*.jsonl`).
