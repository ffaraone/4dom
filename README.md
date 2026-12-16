# 4dom

> **Capicúa** (KPQA for short) is the platform's public name: it is on the logo, the favicon and
> the exported videos (logo files in `frontend/src/brand/`). `4dom` stays the code name (repository, packages, `FOURDOM_` settings).

**4dom** is a web application for teaching and studying **international domino for pairs**
(double-six set, 4 players, 7 tiles each).

You record a real or invented hand move by move: the tiles each player holds, who opens, every
tile played (or pass) until the hand ends, and how long each player **thought** before playing.
4dom checks each move against the rules, draws the table, and exports any position as an image.
You can then use it in a lesson, a book or a discussion.

![Play tab: the current player picks a tile, legal ends are highlighted](docs/screenshots/03-game-play.png)

> 📖 **User guide**: the documentation for people who *use* the application is in [`docs/`](docs/)
> and is built with MkDocs Material. Read it locally with `make docs-serve`. See
> [Documentation](#documentation).
>
> 🤖 **Contributing with an AI agent?** Start with [`AGENTS.md`](AGENTS.md).

---

## Features

- **Game authoring**: create, edit and delete games. Each game has four named players, their
  hands, the opening player and the ordered list of moves.
- **Rules engine**: illegal moves, duplicated tiles and incomplete hands are rejected. The hand
  ends on a *domino* (a player goes out) or when it is *blocked* (four consecutive passes). The
  result and the points are worked out for you.
- **Thinking time**: every move records how long the player thought before playing:
  **N** none, **S** short, **M** mid or **L** large. It is drawn as a callout next to the tile
  and can be changed later.
- **Faithful table rendering**: the opening tile, doubles and the bends at the table edge follow
  the conventions of the game. You can force or forbid a bend on any tile.
- **Export**: download the current position as **SVG** (vector) or **PNG** (3× resolution).
  There are four themes: green felt, blue, wood and *paper* for print.
- **English and Spanish (Spain)**: a language selector in the top bar and on the sign-in page.
  The choice is saved with the account; error messages are translated too.
- **Accounts and backoffice**: there is no public sign-up. Administrators create accounts. People sign in with
  **Google** (social login), or with GitHub or a password. Administrators manage accounts in the
  backoffice, see each account's last login, block users and review video publication requests.
- **Sharing and publishing**: the owner of a game shares it read-only or for edit (editors are
  co-authors) and publishes it for everyone. Published games and videos can be rated. Admins
  see everything and moderate, but never edit (see
  [`specs/access-policy.md`](specs/access-policy.md)).

## Screenshots

| | |
| --- | --- |
| ![Sign in](docs/screenshots/01-login.png) **Sign in** with Google or a password | ![Games list](docs/screenshots/02-games-list.png) **Games**: create, open and delete |
| ![Setup](docs/screenshots/07-game-setup-editor.png) **Setup**: players, hands, who opens | ![Play](docs/screenshots/03-game-play.png) **Play**: tiles, passes and thinking time |
| ![Display](docs/screenshots/05-game-display.png) **Display**: theme, size, export | ![Finished](docs/screenshots/06-game-finished-paper.png) **Result** of a blocked hand, *paper* theme |
| ![Frozen setup](docs/screenshots/04-game-setup-frozen.png) Setup is locked once moves exist | ![Backoffice](docs/screenshots/08-backoffice.png) **Backoffice**: accounts and roles |

The screenshots use the demo data from `make seed`. `make screenshots` regenerates them, in
English (`docs/screenshots/`) and Spanish (`docs/screenshots/es/`), on a throw-away stack.

## Tech stack

| Layer    | Technology                                                                    |
| -------- | ----------------------------------------------------------------------------- |
| Backend  | Python 3.12, FastAPI, SQLAlchemy 2 (async) + asyncpg, Alembic, Authlib, Typer |
| Database | PostgreSQL 17 (SQLite in memory for the unit tests)                           |
| Frontend | React 19, TypeScript, Vite, React Router, Tailwind CSS v4, Untitled UI React (React Aria), Lucide icons. Light/dark/system mode. The table is pure SVG |
| Tooling  | uv, ruff, bandit, pytest · prettier, tsc, vitest · prek (pre-commit)          |
| Dev env  | One Docker image (`dev.Dockerfile`) shared by docker compose and the devcontainer |
| Docs     | MkDocs + Material for MkDocs                                                  |

## Quick start

Requirements: Docker with the compose plugin, and `make`.

```bash
cp .env.example .env     # docker compose needs it; the defaults work as they are
make up                  # builds the dev image, starts db + api + frontend
make seed                # optional, in another terminal: demo accounts and three games
```

Open <http://localhost:5173> and sign in with the bootstrap admin from `.env`
(`admin@example.com` / `admin1234` by default). The interactive API docs are at
<http://localhost:5173/api/docs>.

Only port **5173** is published on the host. The Vite dev server proxies `/api` to the `app`
service. The database is reachable only inside the compose network
(`docker compose exec db psql -U domino`). Its data lives in `./pg_data`, which is git-ignored.

## Configuration

Every setting is an environment variable prefixed with `FOURDOM_`, read from `.env` (see
[`.env.example`](.env.example)). The most important ones:

| Variable                                         | Purpose                                                          |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| `FOURDOM_POSTGRES_*` / `FOURDOM_DATABASE_URL`    | Database connection (the full URL wins when set)                 |
| `FOURDOM_SECRET_KEY`                             | Signs the session JWT. **Change it in production**               |
| `FOURDOM_ADMIN_EMAIL` / `_PASSWORD` / `_NAME`    | Bootstrap admin (the *owner*), created only when no user exists  |
| `FOURDOM_FRONTEND_URL` / `FOURDOM_BACKEND_URL`   | Public URLs, used for redirects and OAuth callbacks              |
| `FOURDOM_GOOGLE_CLIENT_ID` / `_SECRET`           | Enables "Continue with Google"                                   |
| `FOURDOM_GITHUB_CLIENT_ID` / `_SECRET`           | Enables "Continue with GitHub"                                   |
| `FOURDOM_COOKIE_SECURE`                          | Set to `true` behind HTTPS                                       |
| `FOURDOM_MEDIA_DIR`                              | Where saved videos are stored (default: `media/` in the checkout) |
| `FOURDOM_VIDEO_MAX_MB` / `_QUOTA_MB`             | Largest video accepted, and the space per user (300 / 2048 MB)   |
| `FOURDOM_GEOIP_DB`                               | GeoIP database for the place of each login (default: `geoip/dbip-city-lite.mmdb`, from `make geoip`; empty: none) |
| `FOURDOM_TRUSTED_PROXIES`                        | Proxies whose `X-Forwarded-For` is believed (CIDRs; default: loopback and private networks) |

Saved videos are files in `FOURDOM_MEDIA_DIR`, not rows in Postgres: a backup needs **both** the
database and that directory. A reverse proxy in front of the app needs a request body limit of
at least `FOURDOM_VIDEO_MAX_MB`. `uv run python -m app.cli prune-media` deletes files that no
saved video points to (left over after a crash); it is safe to run at any time.

Every login records its time, the client's IP address and an approximate place, shown to admins
only. The place comes from a local DB-IP Lite database (`make geoip`, CC BY 4.0; refresh it
monthly): addresses are never sent to an online service. Behind a reverse proxy, set
`FOURDOM_TRUSTED_PROXIES` to the proxy's address, so the client's `X-Forwarded-For` is believed
from it and from nobody else.

### Social login (Google)

1. In the Google Cloud console, create an OAuth 2.0 client of type *Web application*.
2. Add the authorised redirect URI `http://localhost:5173/api/auth/google/callback`. In other
   environments, use `${FOURDOM_BACKEND_URL}/api/auth/google/callback`.
3. Put the client id and secret in `.env` and restart `app`. The button appears on the login
   page only when both values are set.

A social login only succeeds for an e-mail that **already has an active account**: an
administrator must create it first. On the first login, the Google identity is linked to that
account. GitHub works the same way, with the callback `/api/auth/github/callback`.

## Development

### With docker compose (from the host)

| Command        | What it does                                                               |
| -------------- | -------------------------------------------------------------------------- |
| `make up`      | db + API (`uvicorn --reload`) + frontend (Vite) on <http://localhost:5173> |
| `make start`   | the same stack in the background, so it survives the end of an SSH session |
| `make stop`    | stop the background stack (`make logs` follows it while it runs)          |
| `make test`    | ruff + pytest against a throw-away Postgres, then prettier + eslint + tsc + vitest |
| `make format`  | `ruff --fix` + `ruff format` (frontend: `npm run format`)                  |
| `make bandit`  | security lint of the backend                                               |
| `make seed`    | demo accounts (`maria`, `jose`) and three example games                    |
| `make sample`  | richer sample data: 12 users, ~25 games, shares, published games and videos, ratings (`args="--reset --lang es-ES"`) |
| `make bash`    | a shell in the dev image                                                   |
| `make geoip`   | download the DB-IP Lite city database into `geoip/` (login places; refresh monthly) |
| `make screenshots` | regenerate the user-guide screenshots (English and Spanish)            |
| `make docs-serve` | user guide with live reload on <http://localhost:8001>                  |
| `make docs-build` | build the static user guide into `site/` (strict mode)                  |

GitHub Actions (`.github/workflows/tests.yml`) runs the same checks as `make test` on every pull
request and every push to `main`, and also applies the Alembic migrations to an empty Postgres.

### In the devcontainer

"Reopen in Container" (VS Code) or open the project with PyCharm's devcontainer support. The
IDE attaches to the `app` service. The `frontend`, `db` and `test_db` services run next to it.

```bash
make backend                 # alembic upgrade head + uvicorn --reload on :8000
uv run pytest                # backend tests (SQLite in memory)
cd frontend && npm test      # frontend tests
```

### Without Docker

```bash
cd backend && uv sync && uv run alembic upgrade head && uv run uvicorn app.main:app --reload
cd frontend && npm install && npm run dev
```

Point `FOURDOM_POSTGRES_*` at a PostgreSQL instance and set
`FOURDOM_BACKEND_URL=http://localhost:8000`.

### Database migrations

```bash
make migrate                         # alembic upgrade head
make revision m="add something"      # autogenerate a new migration
```

### Creating accounts from the terminal

```bash
cd backend && uv run python -m app.cli create-user someone@example.com "Some One" \
    [--username someone] [--password secret123] [--admin]
```

Omit `--password` to create an account that can only sign in with Google or GitHub.

## Project layout

```
backend/
  app/api/          REST endpoints: auth (password + OAuth), admin (backoffice), games
  app/domino/       tiles.py + engine.py: the rules engine (pure Python, no I/O)
  app/models/       SQLAlchemy models: users, oauth_accounts, games, videos
  app/schemas/      Pydantic request/response models
  app/core/         settings (FOURDOM_*), security (bcrypt, JWT), error codes, languages,
                    storage.py (saved files), mp4.py (reads an MP4's duration and tracks)
  alembic/          migrations
  scripts/          seed_demo.py, seed_sample.py (+ sample/clip.mp4), screenshots.py, export_*.py
  tests/            pytest: engine + API
frontend/
  src/pages/        Login, Games, Game (setup / play / display tabs), Admin
  src/components/   Tile, Table (SVG scene), HandEditor
  src/domino/       layout.ts (table geometry), export.ts (SVG/PNG download),
                    visibility.ts (which hands are face up)
  src/i18n/         i18next setup, locales/en.json + es-ES.json, error translation
docs/               user guide (MkDocs Material, *.es.md in Spanish) and screenshots
mkdocs.yml          documentation site configuration
dev.Dockerfile      the dev image · docker-compose.yaml the services · .devcontainer/ IDE setup
```

## API overview

| Method           | Path                         | Purpose                                         |
| ---------------- | ---------------------------- | ----------------------------------------------- |
| POST             | /api/auth/login              | e-mail or username + password (sets the cookie) |
| GET              | /api/auth/{provider}/login   | start a Google/GitHub login                     |
| GET              | /api/auth/me                 | current user                                    |
| PATCH            | /api/auth/me                 | change your own settings and profile: `{language, replay, video, name, bio, city, country}` (`country`: ISO 3166-1 alpha-2) |
| PUT/DELETE       | /api/auth/me/avatar          | a new profile photo (multipart `file`: JPEG, PNG or WebP; stored as a 512 px WebP) / remove it |
| GET/POST         | /api/admin/users             | list (admin, with each account's last login: time, IP, approximate place) / create (owner) accounts |
| PATCH/DELETE     | /api/admin/users/{id}        | update (admin; `is_active: false` blocks a user, never an admin) / delete (owner) an account |
| GET              | /api/admin/reviews           | videos waiting for review, oldest request first (admin) |
| POST             | /api/admin/reviews/{id}      | accept `{accept: true}` or reject `{accept: false, reason}` a publication request (admin); the game's owner is notified |
| GET              | /api/notifications           | your in-app notifications and the unread count  |
| POST             | /api/notifications/read      | mark notifications read: `{ids}`, or all without it |
| GET/POST         | /api/games                   | list (`?scope=mine\|shared\|all`, `all` for admins) / create games |
| GET/PATCH/DELETE | /api/games/{id}              | read (with derived state) / update (owner and editors: everything but `audience`; owner: `audience: private\|public`, published at once; an admin may only unpublish) / delete (owner or admin) |
| POST             | /api/games/{id}/copy         | a private copy of a game you may edit           |
| PUT/DELETE       | /api/games/{id}/rating       | rate a public game `{stars: 1..5}` / remove your rating (not its authors: owner and editors) |
| POST             | /api/games/{id}/moves        | play `{tile, end, thinking}` or pass `{thinking}` |
| PATCH            | /api/games/{id}/moves/{n}    | change the thinking time of move *n* (1-based)  |
| DELETE           | /api/games/{id}/moves/last   | undo the last move (see `auto_pass` below)      |
| POST             | /api/games/{id}/moves/reset  | remove all moves                                |
| GET/POST         | /api/games/{id}/videos       | the game's saved videos and your space / save an MP4 (body: the file, metadata in the query) |
| GET/PATCH/DELETE | /api/videos/{id}             | one video / rename it (owner and editors) or unpublish it (`audience: private`: the game's owner or an admin) / delete it and its files (the game's owner or an admin) |
| POST/DELETE      | /api/videos/{id}/publication | ask an admin to publish the video / withdraw the request (the game's owner) |
| GET              | /api/videos/{id}/file        | the MP4, with `Range` support; `?download=1` to save it |
| PUT/DELETE       | /api/videos/{id}/rating      | the same for a public video (not its game's authors) |
| GET/PUT          | /api/videos/{id}/poster      | the video's picture / set it (raw JPEG, PNG or WebP body; stored as a JPEG, 960 px wide at most) |
| GET              | /api/explore/games           | published games: `?q=` (title), `owner` (also co-authored), `sort=newest\|rating` (weighted), `limit`, `offset` |
| GET              | /api/explore/videos          | published videos, the same                      |
| GET              | /api/games/{id}/shares       | who the game is shared with (owner)             |
| PUT/DELETE       | /api/games/{id}/shares/{user_id} | share `{permission: view\|edit}` or unshare (owner; an editor is a co-author); a user removes their own share to leave |
| GET              | /api/users                   | the user directory: `?q=` (name or username, no accents needed), `country`, `limit`, `offset` |
| GET              | /api/users/{id}              | a profile: name, username, bio, city, country, photo URL, member since, published games and videos |
| GET              | /api/users/{id}/avatar       | the profile photo (WebP; its URL changes with every new photo) |

Moves take `auto_pass: true` to pass at once for every following player who holds no tile that
fits; `DELETE …/moves/last?auto_pass=true` then takes those passes back with the move before
them. A hand ends as soon as nobody can play (no round of passes needed).

Games can be shared with other users, read-only or for edit (F8). Every game carries `access`
(`owner`, `edit` or `view`: what *you* may do) and `owner`. Who sees and does what is written in
[`specs/access-policy.md`](specs/access-policy.md) and decided in one place,
`backend/app/core/access.py`. Moves, undo and reset take an optional `expected_moves`
(the number of moves you saw): when someone else changed the game meanwhile, the server
answers 409 `games.stale` instead of applying the change to a position you never saw.

The full, interactive reference is served at `/api/docs` (OpenAPI).

Errors have a stable code that the frontend translates; `message` is English, for logs and
clients that do not know the code:

```json
{"detail": {"code": "domino.not_held", "message": "move 3: west does not hold 6-4",
            "params": {"seat": 3, "tile": [6, 4], "move": 3}}}
```

The codes are listed in `backend/app/core/errors.py` (API) and `app/domino/engine.py` (rules).
Request validation errors (422) keep FastAPI's shape; the frontend shows them as code
`validation`.

## Documentation

The user guide lives in [`docs/`](docs/) and is configured in [`mkdocs.yml`](mkdocs.yml).

```bash
make docs-serve    # http://localhost:8001, reloads on save
make docs-build    # static site in ./site (fails on broken links)
```

Without Docker: `pip install -r docs/requirements.txt && mkdocs serve`.

Publishing a GitHub release builds the guide and deploys it to GitHub Pages
(`.github/workflows/docs.yml`; it can also be run by hand from the Actions tab). The repository
needs *Settings → Pages → Source: GitHub Actions*.
