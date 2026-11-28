# 4dom — international domino for pairs, for the page

A small web application to **author games of international domino for pairs** (double-six set,
4 players, 7 tiles each) move by move and render the table beautifully, so that positions can be
captured as figures for a book.

- **Backend**: Python 3.12, FastAPI, SQLAlchemy 2 (async) + asyncpg, Alembic, PostgreSQL 16.
- **Frontend**: React 18 + TypeScript + Vite. The table is pure SVG, exportable as SVG or 3× PNG.
- **Auth**: accounts are created in the backoffice (admin UI or CLI) by the initial admin
  only. People sign in with e-mail or username + password, or with Google / GitHub (Authlib);
  a social login only succeeds for an e-mail that already has an account.
- **Dev environment**: one dev image (`dev.Dockerfile`: Python 3.12, uv, ty, prek, Node 24,
  Claude Code, oh-my-bash + starship) used by every `docker compose` service and by the
  devcontainer (VS Code or PyCharm).

## Quick start

```bash
cp .env.example .env     # required by docker compose; defaults work out of the box
make up                  # = docker compose up --build app frontend (db starts as a dependency)
```

Open <http://localhost:5173> and sign in with the bootstrap admin from `.env`
(`admin@example.com` / `admin1234` by default; the account is created only when the user table
is empty). API docs live at <http://localhost:5173/api/docs>.

Only the frontend port (5173) is published on the host. The vite dev server proxies `/api` to
the `app` service, and the database is reachable only from the compose network, so nothing
collides with services already running on your machine. Postgres data lives in `./pg_data`
(git-ignored). To poke at things directly:

```bash
docker compose exec db psql -U domino     # database shell
curl http://localhost:5173/api/health     # the API, through the proxy
make bash                                 # a shell in the dev image
```

### Compose services

| Service         | Purpose                                                              |
| --------------- | -------------------------------------------------------------------- |
| `app`           | API: `alembic upgrade head` + `uvicorn --reload` (healthcheck on /api/health) |
| `frontend`      | vite dev server, publishes 5173, proxies `/api` to `app`             |
| `db`            | postgres:17 on `./pg_data`                                           |
| `test_db`       | same image, tmpfs, used by `app_test`                                |
| `app_test`      | `ruff check`, `ruff format --check`, `pytest` against `test_db`      |
| `frontend_test` | prettier check, `tsc`, vitest                                        |
| `format`        | `ruff --fix` + `ruff format`                                         |
| `bandit`        | security lint of the backend                                         |
| `bash`          | interactive shell                                                    |

`make test`, `make format`, `make bandit` wrap the one-shot services with `docker compose run
--rm`. Pre-commit hooks run with `prek` (`.pre-commit-config.yaml`): `prek install` once.

### Devcontainer

"Reopen in Container" (VS Code) or open the project with PyCharm's devcontainer support. The IDE
attaches to the `app` service, whose command is overridden to `sleep infinity`; `frontend`,
`db` and `test_db` run next to it. Inside the container:

```bash
make backend                 # alembic upgrade head + uvicorn --reload on :8000 (frontend proxies to it)
uv run pytest                # backend tests (SQLite in memory)
cd frontend && npm test      # frontend tests
```

The virtualenv is `/opt/venv` (`uv` knows the project through `UV_PROJECT=/app/backend`), so
`uv run ...`, `pytest`, `ruff` aliases work from any directory. Your `~/.ssh`, `~/.npmrc` and
`~/.config/starship.toml` are mounted; Claude Code config and the prek cache live in named
volumes.

### Without Docker

```bash
cd backend && uv sync && uv run alembic upgrade head && uv run uvicorn app.main:app --reload
cd frontend && npm install && npm run dev
```

Point `FOURDOM_POSTGRES_*` (or `FOURDOM_DATABASE_URL`) at a PostgreSQL instance and set
`FOURDOM_BACKEND_URL=http://localhost:8000` (see `.env.example`).

## Social login

Create OAuth apps and put the credentials in `.env`. A provider only appears on the login page
when both of its variables are set.

| Provider | Authorised redirect URI                                  |
| -------- | -------------------------------------------------------- |
| Google   | `http://localhost:5173/api/auth/google/callback`         |
| GitHub   | `http://localhost:5173/api/auth/github/callback`         |

The callback goes through the frontend port because that is the only one published; it is
proxied to the backend. The redirect URI is built from `FOURDOM_BACKEND_URL`, so change both together
if you run the backend elsewhere.

After the callback the backend looks the e-mail up: if an active account exists, the provider is
linked to it and a session cookie (JWT, httpOnly) is issued; otherwise the user is sent back to
the login page with `not_invited`. In production set `FOURDOM_BACKEND_URL`,
`FOURDOM_FRONTEND_URL`, `FOURDOM_SECRET_KEY` and `FOURDOM_COOKIE_SECURE=true`.

## Backoffice

Admins see a **Backoffice** link. The admin bootstrapped from `.env` on first start is the
**owner**: only that account can create accounts (e-mail, optional username, name, role,
optional password), change roles and delete accounts. Other admins see the list and can set or
reset passwords and usernames, rename and deactivate users. Nobody but the owner can edit the
owner. The same from a terminal, which bypasses these checks:

```bash
cd backend && uv run python -m app.cli create-user someone@example.com "Some One" [--username ...] [--password ...] [--admin]
```

Sign-in accepts the e-mail or the username in the first field. Usernames are 3-50 letters,
digits, dots, dashes or underscores, stored lower-case.

## Authoring a game

1. **Setup tab** — type each player's name, pick who opens, and give every seat its 7 tiles
   either by clicking the palette or by typing `6-6 6-4 5-3 …` in the box. "Deal randomly" makes
   a quick fixture. Save. The backend refuses duplicate tiles and incomplete hands.
2. **Play tab** — the current player is highlighted. Click a playable tile in their hand and then
   one of the two highlighted ends on the table, or click a move chip. Pass is offered only when no
   tile fits (configurable). Undo/reset are always available. The hand ends on a domino or when
   four consecutive passes block the game; points are the pips left in all hands.
   Before each move pick the **thinking time** the player took: **N** none, **S** short,
   **M** mid, **L** large. It is stored with the move, drawn as a small S/M/L pill on the tile
   (with a legend under the table) and can be changed later by clicking the badge in the move
   list. N draws nothing.
3. **Display tab** — theme (green felt, blue, wood, or *paper* for print), table size, move
   numbers on tiles, hands and names on/off, and export to **SVG** (vector) or **PNG** (3×).

### Table rules implemented by the renderer

- Seats: south, east, north, west; play goes **counter-clockwise** (S → E → N → W). South–north
  and east–west are partners.
- The opening **double** is laid **parallel to the player** who opens (crosswise to the line).
- The opening **non-double** is laid **perpendicular to the player, highest number towards the
  partner**. End 0 of the line grows towards the partner, end 1 towards the opener.
- Every later double is laid crosswise. When an arm reaches the rim it bends
  **counter-clockwise** (seen from above) and spirals inward on later bends.
- You can override the automatic bends for any tile: in the play tab click a tile on the table to
  force a bend before it, click again to forbid one, and once more to go back to automatic. These
  choices are stored with the game, so a figure can be regenerated identically later.

The engine lives in `backend/app/domino/engine.py` (rules, legality, scoring) and the geometry in
`frontend/src/domino/layout.ts`; both have unit tests.

## Project layout

```
backend/
  app/api/        auth (password + OAuth), admin backoffice, games
  app/domino/     tiles + rules engine
  app/models/     SQLAlchemy models (users, oauth_accounts, games)
  alembic/        migrations (async env)
  tests/          pytest (SQLite in memory by default, test_db postgres in app_test)
frontend/
  src/components/ Tile.tsx (SVG tile), Table.tsx (scene), HandEditor.tsx
  src/domino/     layout.ts (geometry), export.ts (SVG/PNG download)
  src/pages/      Login, Games, Game editor, Admin
  scripts/        render-sample.tsx: renders sample positions to samples/*.svg without a browser
dev.Dockerfile    the one dev image; docker-compose.yaml the services
.devcontainer/    IDE devcontainer attached to the `app` service
```

## Useful commands

```bash
make test       # app_test (ruff + pytest on test_db) + frontend_test (prettier, tsc, vitest)
make format     # ruff --fix + ruff format
make bandit     # security lint
make seed       # demo accounts (maria, jose) and three example games, stack must be up
make revision m="add something"   # new alembic migration (autogenerate)
cd frontend && npm run render-sample   # sample SVGs for a quick look at the table
```

## API overview

| Method | Path                           | Purpose                                   |
| ------ | ------------------------------ | ----------------------------------------- |
| POST   | /api/auth/login                | e-mail or username + password (cookie)    |
| GET    | /api/auth/{provider}/login     | start Google/GitHub login                 |
| GET    | /api/auth/me                   | current user                              |
| GET/POST | /api/admin/users             | list (admin) / create accounts (owner)    |
| PATCH/DELETE | /api/admin/users/{id}    | update (admin) / delete account (owner)   |
| GET/POST | /api/games                   | list/create games                         |
| GET/PATCH/DELETE | /api/games/{id}      | read (with derived state)/update/delete   |
| POST   | /api/games/{id}/moves          | play `{tile, end, thinking}` or pass `{thinking}` |
| PATCH  | /api/games/{id}/moves/{n}      | change the thinking level of move n (1-based) |
| DELETE | /api/games/{id}/moves/last     | undo                                      |
| POST   | /api/games/{id}/moves/reset    | remove all moves                          |

Every game response carries `state`: remaining hands, placed tiles with their orientation
(`inner`/`outer` pips), open ends, legal moves for the current seat, and the result.

## Screenshots

Captured from the running app (`docs/screenshots/`). Demo data comes from
`backend/scripts/seed_demo.py`.

| | |
| --- | --- |
| ![play](docs/screenshots/03-game-play.png) Play tab: tile selected, legal end highlighted | ![finished](docs/screenshots/06-game-finished-paper.png) Blocked game, paper theme |
| ![setup](docs/screenshots/07-game-setup-editor.png) Setup: hand editor with live preview | ![display](docs/screenshots/05-game-display.png) Display options and export |
| ![games](docs/screenshots/02-games-list.png) Games list | ![admin](docs/screenshots/08-backoffice.png) Backoffice |
