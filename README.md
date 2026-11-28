# 4dom — international domino for pairs, for the page

A small web application to **author games of international domino for pairs** (double-six set,
4 players, 7 tiles each) move by move and render the table beautifully, so that positions can be
captured as figures for a book.

- **Backend**: Python 3.12, FastAPI, SQLAlchemy 2 (async) + asyncpg, Alembic, PostgreSQL 16.
- **Frontend**: React 18 + TypeScript + Vite. The table is pure SVG, exportable as SVG or 3× PNG.
- **Auth**: accounts are created in the backoffice (admin UI or CLI). People sign in with
  Google or GitHub (Authlib) — a social login only succeeds for an e-mail that already has an
  account — or with a password when one was set.
- **Dev environment**: Docker Compose and a VS Code devcontainer.

## Quick start

```bash
cp .env.example .env          # defaults work out of the box
docker compose up --build     # db + backend (:8000) + frontend (:5173)
```

Open <http://localhost:5173> and sign in with the bootstrap admin from `.env`
(`admin@example.com` / `admin1234` by default; the account is created only when the user table
is empty). API docs live at <http://localhost:8000/api/docs>.

If port 5432 is already taken on your machine, set `POSTGRES_PORT=55432` (or any free port) in
`.env`; the containers talk to each other on the internal network regardless.

### VS Code devcontainer

"Reopen in Container". The `workspace` service has Python + uv + Node, the database runs next to
it, and `post-create.sh` installs both dependency sets. Then, in two terminals:

```bash
make backend    # alembic upgrade head + uvicorn --reload on :8000
make frontend   # vite on :5173 (proxies /api to the backend)
```

### Without Docker

```bash
cd backend && uv sync --all-extras && uv run alembic upgrade head && uv run uvicorn app.main:app --reload
cd frontend && npm install && npm run dev
```

`DATABASE_URL` must point to a PostgreSQL instance (see `.env.example`).

## Social login

Create OAuth apps and put the credentials in `.env`. A provider only appears on the login page
when both of its variables are set.

| Provider | Authorised redirect URI                                  |
| -------- | -------------------------------------------------------- |
| Google   | `http://localhost:8000/api/auth/google/callback`         |
| GitHub   | `http://localhost:8000/api/auth/github/callback`         |

After the callback the backend looks the e-mail up: if an active account exists, the provider is
linked to it and a session cookie (JWT, httpOnly) is issued; otherwise the user is sent back to
the login page with `not_invited`. In production set `BACKEND_URL`, `FRONTEND_URL`,
`SECRET_KEY` and `COOKIE_SECURE=true`.

## Backoffice

Admins see a **Backoffice** link: create accounts (e-mail, name, role, optional password),
enable/disable them, change roles, set or reset passwords, delete. The same from a terminal:

```bash
cd backend && uv run python -m app.cli create-user someone@example.com "Some One" [--password ...] [--admin]
```

## Authoring a game

1. **Setup tab** — type each player's name, pick who opens, and give every seat its 7 tiles
   either by clicking the palette or by typing `6-6 6-4 5-3 …` in the box. "Deal randomly" makes
   a quick fixture. Save. The backend refuses duplicate tiles and incomplete hands.
2. **Play tab** — the current player is highlighted. Click a playable tile in their hand and then
   one of the two highlighted ends on the table, or click a move chip. Pass is offered only when no
   tile fits (configurable). Undo/reset are always available. The hand ends on a domino or when
   four consecutive passes block the game; points are the pips left in all hands.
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
  tests/          pytest (runs on SQLite in memory, no services needed)
frontend/
  src/components/ Tile.tsx (SVG tile), Table.tsx (scene), HandEditor.tsx
  src/domino/     layout.ts (geometry), export.ts (SVG/PNG download)
  src/pages/      Login, Games, Game editor, Admin
  scripts/        render-sample.tsx: renders sample positions to samples/*.svg without a browser
.devcontainer/    VS Code devcontainer on top of docker-compose.yml
```

## Useful commands

```bash
make test       # backend pytest + frontend vitest
make lint       # ruff + prettier + tsc
make revision m="add something"   # new alembic migration (autogenerate)
cd frontend && npm run render-sample   # sample SVGs for a quick look at the table
```

## API overview

| Method | Path                           | Purpose                                   |
| ------ | ------------------------------ | ----------------------------------------- |
| POST   | /api/auth/login                | password login (sets cookie)              |
| GET    | /api/auth/{provider}/login     | start Google/GitHub login                 |
| GET    | /api/auth/me                   | current user                              |
| GET/POST | /api/admin/users             | list/create accounts (admin)              |
| PATCH/DELETE | /api/admin/users/{id}    | update/delete account (admin)             |
| GET/POST | /api/games                   | list/create games                         |
| GET/PATCH/DELETE | /api/games/{id}      | read (with derived state)/update/delete   |
| POST   | /api/games/{id}/moves          | play a tile `{tile, end}` or pass `{}`    |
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
