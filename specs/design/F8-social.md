# F8 — Sharing, publishing and profiles: design

Status: in progress (PR 1–5 merged, PR 6) · Last updated: 2026-12-13 · Requirements: [F8 in feature-requirements.md](../feature-requirements.md#f8--sharing-publishing-and-profiles)

## Summary

- **One access policy.** Every "can this user see or change this game or video?" question
  goes through one new module, `backend/app/core/access.py`. Today the answer is spread over
  `_get_owned` (games) and `_get_video` (videos). Paid channels later will change that one
  module, not every router.
- **Sharing a game** with named users, as *view* or *edit*, is stored in a new
  `game_shares` table. Editors record moves and change the setup and display. They cannot
  delete, share or publish the game.
- **Publishing.** Games and videos get an `audience` column: `private` (the default) or
  `public`. A public game or video is visible to every user and is always read-only for
  everyone except its owner. The column is an enum, not a boolean, so a later `channel`
  value (paid content) fits without a new rule everywhere.
- **Videos** follow their game: whoever can view a game can watch its videos. A video can
  also be published on its own, without its game, and is then watched on its own page.
- **People.** Every user gets a profile: display name (already `name`), an optional
  `username`, a short bio and a profile photo. A *People* page lists and searches active
  users; a profile page shows that user's published games and videos. E-mail addresses stay
  visible to admins only.
- **Admins** keep seeing and changing everything, published or not, through the same policy.
- **Concurrent edits.** A shared game can have two editors at the same time, so a new move
  carries the number of moves the client saw. A stale move is refused with 409 instead of
  being appended to a position the editor never saw.
- Three pull requests: access policy and sharing; profiles and the people directory;
  publishing and the *Explore* page. One Alembic migration per PR.

## Goals and non-goals

Goals: requirements F8.1 to F8.20, and a data model and access policy that paid channels
(a later phase) can extend without rewriting the routers.

Non-goals:

- **Payments, channels and subscriptions.** Only the hooks they need (see
  [Preparing for paid channels](#preparing-for-paid-channels)).
- **Sharing with a class** (F7.2). The share table is shaped so a class can be a grantee
  later.
- **Notifications** ("Ana shared a game with you"). The *Shared with me* list is the only
  signal in this phase.
- **Comments and follows.** Not asked for. Follows would fit later as a table beside
  `game_shares`. Star ratings were added later (PR 5).
- **Live updates** between two editors of the same game. Each editor sees the other's
  moves on the next load. The stale-move check (F8.6) keeps the data right.
- **Hiding hands from viewers.** A viewer of a shared or published game gets every hand,
  as the owner does today. Hand visibility (F2) stays a teaching display choice; F5 and F7
  bring server-side hidden information where it matters.

## Current state

| Area | Today | Change for F8 |
| --- | --- | --- |
| Game access | `_get_owned`: owner or admin, else 404 | `access.game_access(user, game)` → `owner` / `edit` / `view` / `None` |
| Game list | Own games (admins: all) | Tabs: *Mine*, *Shared with me*; admins keep *All* |
| Video access | `_get_video` → `_get_owned(game)` | `access.video_access(user, video)`, which also allows a public video of a private game |
| Video files | `FileResponse`, `Cache-Control: private` | Unchanged: every request is checked, so unpublishing is immediate |
| User | `name`, `username` (nullable, unique), `email`, `role`, settings | `bio`, `avatar_key`, `avatar_version`, `name_search` |
| Users list | `/admin/users`, admins only | New `/users` directory for everyone, without e-mail |
| Moves | `POST /games/{id}/moves` appends after a full replay | Optional `expected_moves`; 409 when it does not match |
| Display settings | Saved to the game's `layout` on every change | Saved only for owner and editors; viewers change them locally, not on the server |

## Access policy: `backend/app/core/access.py` (new)

```python
class Access(enum.IntEnum):     # ordered: a higher level includes the lower ones
    view = 1
    edit = 2
    owner = 3                   # delete, share, publish, rename

async def game_access(db, user, game) -> Access | None:
    if user.role == admin or game.owner_id == user.id: return Access.owner
    share = await db.get(GameShare, (game.id, user.id))
    if share: return Access(share.permission)
    if game.audience == Audience.public: return Access.view
    return None

async def video_access(db, user, video) -> Access | None:
    if user.role == admin or video.owner_id == user.id: return Access.owner
    game = await game_access(db, user, game_of(video))
    if game is not None: return min(game, Access.view)   # game owner can also delete it
    if video.audience == Audience.public: return Access.view
    return None

def visible_games(user) -> Select    # the same rules as a WHERE clause, for lists
def visible_videos(user) -> Select
```

Routers use two helpers on top:

```python
async def get_game(db, user, game_id, need: Access) -> tuple[Game, Access]
async def get_video(db, user, video_id, need: Access) -> tuple[Video, Access]
```

They answer **404** when the user has no access at all (as today: we do not reveal that a
game exists) and **403** when the user can see it but not do this: `games.read_only` for a
viewer, `games.owner_only` for an editor, `videos.owner_only` for a video. The
game owner gets `owner` on the game's videos too (they can delete a video an editor saved on
their game); the rows above say so.

Admins are `owner` everywhere. That keeps today's behaviour ("admins: all games, account
help") and covers F8.19.

A test module `tests/test_access.py` checks the policy as a table: for each kind of user
(owner, editor, viewer, stranger, admin) and each audience, the expected level for a game and
for a video.

## Data model

One migration per PR (`0008_game_shares`, `0009_profiles`, `0010_audience`).

```python
class Audience(enum.StrEnum):
    private = "private"
    public = "public"
    # later: channel = "channel" (+ channel_id)

class SharePermission(enum.StrEnum):
    view = "view"
    edit = "edit"

class GameShare(Base):                       # models/share.py
    __tablename__ = "game_shares"
    game_id   = FK games.id, ondelete CASCADE, primary key
    user_id   = FK users.id, ondelete CASCADE, primary key, index
    permission: SharePermission
    created_by = FK users.id, ondelete SET NULL, nullable
    created_at

# Game and Video
audience: Audience = Audience.private         # server_default "private", index
published_at: datetime | None                 # set when audience becomes public, for "newest"

# User
bio: str | None                               # String(500), plain text
avatar_key: str | None                        # "avatars/<user id>.webp" in the media storage
avatar_version: int = 0                       # bumped on every upload, used in the URL
name_search: str                              # lower-case, accents removed: name + username
```

Why `name_search`: users will search "jose" and expect "José". Postgres has `unaccent`, SQLite
does not, and the tests run on both. A column filled in Python (`unicodedata` NFKD, drop
combining marks, `casefold()`) on every name or username change works the same everywhere.
The migration fills it for existing rows.

Why a composite primary key on `game_shares`: one share per game and user, and the lookup in
`game_access` is a primary-key `get`. A class grantee (F7) would move to an `id` key with
`user_id` or `class_id`; that is a later migration on a small table.

Deleting cascades: a game deletes its shares; a user deletes the shares they received.
Avatars are files, so `api/media.py` gains `avatar_key` clean-up when a user is deleted
(collect before the commit, delete after it, as for videos).

## Sharing (PR 1)

### Endpoints

| Method | Path | Who | What |
| --- | --- | --- | --- |
| `GET` | `/games?scope=mine\|shared\|all` | user | `mine` (default), `shared` (shared with me), `all` (admins) |
| `GET` | `/games/{id}/shares` | owner | `[{user: UserCard, permission, created_at}]` |
| `PUT` | `/games/{id}/shares/{user_id}` | owner | `{permission}`: add or change a share |
| `DELETE` | `/games/{id}/shares/{user_id}` | owner, or that user (leave a shared game) | remove |

`PUT` refuses the owner themselves and inactive users (422 `shares.invalid_user`). Sharing
with an admin is allowed but pointless; the dialog does not hide admins.

`GameOut` and `GameSummary` gain:

```python
access: Literal["owner", "edit", "view"]       # what *this* user may do
owner: UserCard                                # {id, name, username, avatar_url}
audience: Audience
shared_count: int                              # owner only, else 0
```

The existing mutating endpoints (`PATCH /games/{id}`, moves, thinking, undo/reset) ask for
`Access.edit`; `DELETE /games/{id}` asks for `Access.owner`. Saving a video asks for
`Access.edit` on the game; the video is counted in the **saver's** quota, as today
(`Video.owner_id` is the saver).

### Concurrent edits (F8.6)

`MoveIn` gains `expected_moves: int | None`. When given and `len(game.moves) !=
expected_moves`, the server answers 409 `games.stale` with `moves=len(game.moves)`. The
frontend always sends it, and on 409 reloads the game and shows a notice ("Someone else
changed this game. It has been reloaded."). Undo and reset carry the same field. Thinking
edits and `PATCH` stay last-write-wins: they cannot make a hand illegal.

To make the check safe against two requests at the same time, the move endpoint reads the
game with `SELECT … FOR UPDATE` on Postgres (`with_for_update()`, ignored by SQLite).

### Frontend

- `GamesPage`: tabs *My games* / *Shared with me* (+ *All* for admins, as now). Shared rows
  show the owner's avatar and name and a *View* / *Edit* badge.
- `GamePage`: a *Share* button (owner only) opens `ShareDialog` (`AppModal`): a user search
  (the directory endpoint, below), a permission select, and the list of current shares with
  change and remove.
- Read-only mode (`access === "view"`): the Setup and Play tabs are not shown; the page opens
  on Display / Replay. Display settings change locally and are **not** saved (`updateLayout`
  skips the API call), with a small note. Export, replay and *Save video* (editors only) work
  as before; a viewer can still export a video to their device.
- A non-owner editor sees Setup and Play, but not *Delete*, *Share* or *Publish*.

The share dialog needs to find users, so PR 1 ships the minimal `GET /users?q=` from PR 2
(name, username, avatar initials). PR 2 adds the photo, the bio and the pages.

## Profiles and people (PR 2)

### Endpoints

| Method | Path | Who | What |
| --- | --- | --- | --- |
| `GET` | `/users?q=&limit=&offset=` | user | active users, `UserCard` + `bio`, sorted by name; `q` matches `name_search` |
| `GET` | `/users/{id}` | user | `Profile`: card, bio, member since, counts of published games and videos |
| `GET` | `/users/{id}/avatar?v=` | user | the WebP, `Cache-Control: private, max-age=31536000, immutable` (the `v` changes on upload) |
| `PATCH` | `/auth/me` | self | gains `bio` and `name`; `username` stays admin-managed (see open questions) |
| `PUT` | `/auth/me/avatar` | self | multipart image, ≤ 5 MB |
| `DELETE` | `/auth/me/avatar` | self | back to initials |

`UserCard = {id, name, username, avatar_url | null}`. It never carries `email`, `role` or
`is_active`; the admin endpoints keep returning those. Inactive users are left out of the
directory and their profiles answer 404 to non-admins, but their published content stays
listed under their name (an admin unpublishes it if needed).

### Photo

The browser lets the user pick an image and crop it to a square (a small cropper on a
canvas, no new dependency), then uploads a 512×512 JPEG or PNG. The server does not trust it:
it opens the file with **Pillow** (new dependency), refuses anything that is not JPEG, PNG or
WebP or is larger than 4096 px a side, applies the EXIF orientation, then re-encodes to a
512×512 WebP with no metadata. Re-encoding removes GPS data and anything hidden in the file.
The file goes to the media storage at `avatars/<user id>.webp` through the existing
`Storage` (`save` to a temp file, `commit`), so an S3 backend later covers it too.

`Avatar` (Untitled UI, already used in the top bar) takes `src={avatar_url}` and falls back
to initials.

### Pages

- **People** (`/people`, new nav item): a search box (debounced) and a list of cards: photo,
  name, `@username`, the first line of the bio, and the number of published games and
  videos. Paginated with *Load more* (offset; the list is small).
- **Profile** (`/people/:id`): photo, name, bio, member since, tabs *Games* and *Videos* with
  their published content. On your own profile: *Edit profile* (modal: name, bio, photo).
- The account menu gains *My profile*.

## Publishing (PR 3)

### Rules

- Only the owner (or an admin) publishes or unpublishes, with `PATCH /games/{id}` or
  `PATCH /videos/{id}` and `{audience}`. `published_at` is set on the first publish and kept
  when it is republished (so the order on *Explore* does not jump).
- Publishing never grants *edit*: a public game is read-only for every user without an edit
  share. A user who already has an edit share keeps it, because it is an explicit grant. The
  policy expresses this by checking the share before the audience.
- A game can be published at any stage, but the *Publish* dialog warns when the hand is not
  finished. The owner can keep editing a published game; viewers see the changes on reload.
- Publishing a game does not publish its videos, and the reverse. The publish dialog for a
  game lists its videos with a checkbox each, so publishing both is one step.
- Admins can unpublish anything (moderation, F8.18) from the game or video page.

### Endpoints

| Method | Path | What |
| --- | --- | --- |
| `GET` | `/explore/games?q=&owner=&limit=&offset=` | public games, newest `published_at` first; `q` matches the title |
| `GET` | `/explore/videos?q=&owner=&limit=&offset=` | public videos, the same |
| `GET` | `/videos/{id}` | unchanged path, now also open to anyone a public video is visible to; gains `game: {id, title} \| null` (null when the viewer cannot open the game) |

The profile tabs use `owner=<id>`.

### Frontend

- **Explore** (`/explore`, new nav item): tabs *Games* and *Videos*, search by title. A game
  card shows the title, the four player names, the result, the owner and the date; a video
  card shows a poster frame (see below), its length, the kind (with or without commentary)
  and the owner.
- **Video page** (`/videos/:id`, new): the player, the title, the owner, and a link to the
  game when the viewer may open it. `SavedVideos` links each video here.
- A *Public* badge on published games and videos everywhere they are listed.

Poster frame: a video card needs an image. The browser already has the video when it
saves it, so right after the upload it takes a frame and sends it with
`PUT /videos/{id}/poster`. The picture is stored next to the MP4 at `videos/<owner>/<id>.jpg`
and re-encoded by Pillow like an avatar. Older videos show a generic tile instead.

## Location, descriptions, co-authors and ratings (PR 4–6)

Added on 2026-12-13, after PR 3: F8.21 to F8.31.

### Profile location (PR 4)

- `User.city` (`String(100)`, free text, trimmed, empty → null) and `User.country`
  (`String(2)`, an ISO 3166-1 alpha-2 code, upper case). The server checks the code against
  a fixed list in `core/countries.py` (no new dependency), so `XX` is a 422.
- Names are never stored: the browser names the country in the UI language with
  `Intl.DisplayNames`, so Spanish users read "España" and English users "Spain".
- **Flags:** emoji flags are not drawn on Windows (it shows two letters), so the flag is an
  SVG from `country-flag-icons` (MIT). Its 3:2 SVGs are imported by URL through a Vite glob,
  so only the flags on screen are downloaded. A `CountryFlag` component draws flag + name.
- The country picker is the Untitled UI combobox with a search, listing the codes from the
  same list sorted by localised name.
- `PATCH /auth/me` takes `city` and `country` (null clears them). `UserCard` and
  `UserProfile` gain both. `GET /users` gains `?country=XX` (F8.22).
- The address is visible to every user (it is a profile field, like the bio): the edit
  dialog says so.

### Game description (PR 4)

- `Game.description: str | None` (`Text`, at most 10,000 characters, checked by the schema).
  It is not part of the setup, so it can change after the first move.
- Editable with `PATCH /games/{id}` by owner and editors (it is content, like the moves;
  `title` stays owner-only). A copy keeps the description.
- **Rendering:** `react-markdown` (MIT) with `remark-gfm` (tables, strike-through, task
  lists). Raw HTML is not rendered (`react-markdown`'s default, no `rehype-raw`), links get
  `target="_blank" rel="noopener noreferrer nofollow"`, images are not rendered (the text
  shows instead) so a description cannot load third-party content. Both libraries are loaded
  on demand with the game page.
- **Editor:** a `MarkdownEditor` component: a textarea with a small toolbar (bold, italic,
  heading, bulleted and numbered list, quote, link) that wraps the selection, *Write* and
  *Preview* tabs, and a character count. No WYSIWYG library: the text stays plain Markdown,
  which is what is stored, and the editor stays small.
- **Where:** an *About* panel on the game page, above the moves, collapsed after the first
  lines; an *Edit description* button for owner and editors opens the editor in a modal.
  Cards show a plain-text excerpt (Markdown stripped, first 160 characters) computed by
  the server (`GameSummary.excerpt`), so a list does not ship whole descriptions.

### Co-authors (PR 5)

- `GameShare.co_author: bool` (default false). Valid only with `permission = edit`:
  changing a share to *view* clears it, removing the share removes it. No new table: a
  co-author is an editor the owner credits.
- `PUT /games/{id}/shares/{user_id}` takes `{permission, co_author}`; the share dialog gets
  a *Co-author* checkbox on edit rows. Owner only, as today.
- `GameSummary` and `GameOut` gain `authors: UserCard[]` (owner first, then co-authors by
  name). Cards and the game page show all of them.
- A co-author's profile lists the public games they co-authored with their own, and
  `published_games` counts them.

### Ratings (PR 5)

```python
class GameRating(Base):          # models/rating.py
    __tablename__ = "game_ratings"
    game_id = FK games.id, ondelete CASCADE, primary key
    user_id = FK users.id, ondelete CASCADE, primary key, index
    stars: int                   # 1..5, CHECK constraint
    created_at, updated_at

class VideoRating(Base):         # the same for videos
    __tablename__ = "video_ratings"
```

Two tables rather than one with a "target type": real foreign keys, so deleting a game,
video or user cascades without code.

Endpoints:

| Method | Path | What |
| --- | --- | --- |
| `PUT` | `/games/{id}/rating` | `{stars: 1..5}`: rate or change |
| `DELETE` | `/games/{id}/rating` | remove your rating |
| `PUT`/`DELETE` | `/videos/{id}/rating` | the same for a video |

Rules, in `core/access.py` next to the rest of the policy (`may_rate_game`,
`may_rate_video`):

- The item must be public (`ratings.not_public`, 409) and visible (404 otherwise, as usual).
- Authors cannot rate (`ratings.own_content`, 403): a game's owner and co-authors; a
  video's saver. Admins rate like any user, except their own content.
- A rating a user gave *before* becoming a co-author is deleted when the owner credits
  them, so authors never rate themselves. Once no longer a co-author, they may rate again.

Output: games and videos gain `rating: {average: float | null, count: int, mine: int | null}`.
For a private item (unpublished) `average` and `count` are hidden (null and 0) for everyone
but authors and admins, and `PUT` is refused; the rows stay, so republishing brings them back
(F8.30).

**User rating** (F8.28): one aggregate over the union of

- ratings of public games where the user is the owner or a co-author, and
- ratings of public videos the user saved.

Each rating counts once per author, in full: a 5-star rating of a game with two authors adds
a 5 to both. `UserCard` and `UserProfile` gain `rating: {average, count}`. Computed with SQL
aggregates on read; the directory computes it for the page of users in one grouped query.
No stored counters for now: a column updated on every rating would need care with
co-authors joining and leaving, and the tables are small. If it gets slow, a materialised
`user_stats` table can be added without changing the API.

**Explore sort** (F8.29): `?sort=newest|rating`. *Best rated* orders by a weighted
(Bayesian) score, so one 5-star vote does not beat forty 4.8s:

    score = (C × m + sum of stars) / (C + number of ratings)

`m` is the mean of all ratings of public items of that kind (games or videos) and `C = 5`
(`RATING_PRIOR_VOTES` in `core/ratings.py`): an item needs about five votes before its own
average dominates. Ties go to more ratings, then newer; unrated items come last. The score
orders lists only: the average shown on cards stays the plain average, which is what users
expect to read.

**UI:** a `StarRating` component (React Aria radio group, keyboard-accessible, half stars
for display only). The game page and the video page show the average and count, and for
users who may rate, five stars to click plus *Remove my rating*. Cards show the average and
count; profiles and people cards show the user rating.

### Sample data (PR 6)

- `backend/scripts/seed_sample.py`, run by `make sample` (the stack must be up), through the
  API like `seed_demo.py`, so every game is validated by the engine. `seed_demo.py` stays as
  it is for the documentation screenshots.
- Creates (logging in as the bootstrap admin, then as each sample user):
  - 12 users `@sample.example` with password `sample-pass`, usernames, bios, cities and
    countries (Spain, Cuba, Puerto Rico, Dominican Republic, Venezuela, Mexico, USA…), and
    generated profile pictures (Pillow: a domino tile on a coloured background, no real faces);
  - about 25 games dealt at random and played to the end by a simple robot (legal moves from
    the API's state, random thinking levels), with Markdown descriptions;
  - shares (view and edit) and co-authors;
  - about two thirds of the games published, some videos (a short committed sample clip,
    `scripts/sample/clip.mp4`, 4 s and about 8 KB, with a generated poster drawn in DejaVu Sans,
    which the app image has, so accents show), some of them public;
  - ratings from other users on public games and videos, skewed so the *Best rated* order
    is interesting.
- `--seed N` makes the run reproducible; `--lang es-ES` writes Spanish titles and
  descriptions.
- A second run stops with a message when the sample users are there (it does not skip them
  one by one, which would leave half-made data). `--reset` first deletes every
  `@sample.example` account (games, videos and files go with them).
- About one game in nine is left unfinished, so drafts show up too.
- Safety: refuses to run unless `API_BASE` is on `localhost`, `127.0.0.1` or the compose
  service name, or `--allow-remote` is given.

## Preparing for paid channels

Payments are out of scope, but these choices keep them possible without a rewrite:

1. **A single policy** (`core/access.py`) for both single items and lists. A later
   `Audience.channel` adds one branch: "the user holds an active entitlement to the item's
   channel". Routers, list queries and file serving already go through it.
2. **`audience` is an enum, not `is_public`.** `channel` becomes a third value with a
   `channel_id` foreign key; `public` stays free.
3. **Files are never served from a public URL.** Videos and posters stream through the API
   with a check on every request, so paid content cannot leak through a cached link. A CDN
   later would use short-lived signed URLs from the same policy.
4. **Content always has a creator** (`owner_id`), shown on every card. Earnings, if any, are
   attributed to that user.
5. **Admins bypass everything**, and the policy has one place that says so.

Sketch of the later model, for reference only: `Channel(owner_id, title, description,
price, currency, audience)`, `ChannelItem(channel_id, game_id | video_id, position)`,
`Entitlement(user_id, channel_id, source, starts_at, ends_at)` filled by a payment provider's
webhook. Self sign-up (out of scope today) will likely be needed before anyone pays.

## i18n

New keys under `share.*`, `publish.*`, `people.*`, `profile.*`, `explore.*` and
`video_page.*` in `en.json` and `es-ES.json`. New error codes: `games.read_only`, `games.owner_only`,
`videos.owner_only`, `games.stale`, `shares.invalid_user`, `shares.not_found`, `users.not_found`,
`avatar.invalid_image`, `avatar.too_large`, each in `API_ERROR_CODES`, the exported
`error-codes.json` and both locales.

## Work plan

### PR 1 — access policy and sharing

1. `core/access.py`, `models/share.py`, migration `0008_game_shares`.
2. Replace `_get_owned` / `_get_video` with the policy helpers; `need` per endpoint.
3. Share endpoints, `scope` on the game list, `access` / `owner` / `shared_count` in the
   schemas; `expected_moves` and the row lock.
4. Minimal `GET /users?q=` and `name_search` (with its back-fill).
5. Frontend: types and client, games list tabs, `ShareDialog`, read-only mode, stale-move
   notice.
6. Tests: `test_access.py` (policy table), sharing and permissions in `test_api.py`
   (viewer cannot move, editor cannot delete or share, stranger gets 404, leave a share,
   user deletion removes shares), stale move; vitest for the read-only page state.

### PR 2 — profiles and people

1. Migration `0009_profiles` (`bio`, `avatar_key`, `avatar_version`), Pillow.
2. Avatar upload, delete and serve; clean-up in `api/media.py`; full `GET /users` and
   `GET /users/{id}`.
3. Frontend: avatar cropper, *Edit profile* modal, People and Profile pages, avatars in the
   top bar, the games list and the share dialog.
4. Tests: image validation (not an image, too big, EXIF stripped, PNG with transparency),
   directory search with accents, no e-mail in `UserCard`, inactive users hidden.

### PR 3 — publishing

1. Migration `0010_audience` (games and videos), `published_at`, poster files.
2. Publish / unpublish, `explore` endpoints, video access for public videos of private
   games, counts on profiles.
3. Frontend: *Publish* dialog, Explore page, video page, *Public* badges, profile tabs.
4. Tests: public game read-only for strangers, edit share survives publishing, public video
   of a private game (video yes, game no, `game: null`), unpublish removes file access
   immediately, admin can unpublish.

### PR 4 — profile location and game description

1. Migration `0011_location_description`: `users.city`, `users.country`, `games.description`.
2. `core/countries.py`, `PATCH /auth/me`, `?country=` on `/users`, description on
   `PATCH /games/{id}`, `excerpt` on summaries.
3. Frontend: country combobox and `CountryFlag`, city and country in the profile dialog,
   profile and people cards, country filter; `MarkdownEditor`, *About* panel, card excerpts.
4. Tests: invalid country, city trimming, country filter; description by owner and editor
   (not viewer), after moves, length limit, excerpt stripping; vitest for the toolbar
   helpers and for HTML not being rendered.

### PR 5 — co-authors and ratings

1. Migration `0012_ratings`: `game_shares.co_author`, `game_ratings`, `video_ratings`.
2. Co-authors in shares and outputs; rating endpoints and rules in `core/access.py`;
   aggregates on items, users and the directory; `sort=rating` on Explore.
3. Frontend: co-author checkbox, author lists, `StarRating`, ratings on cards, pages and
   profiles, the sort on Explore.
4. Tests: who may rate (author, co-author, stranger, private item), change and remove,
   unpublish hides and blocks, the user rating with co-authors and videos, crediting a
   co-author removes their earlier rating, deleting a game or user cascades, sort order.

### PR 6 — sample data

1. `scripts/seed_sample.py`, `scripts/sample/clip.mp4`, `make sample`.
2. Check it on the throw-away stack (twice, to check the second run stops, and with `--reset`).
3. `docker-compose.screenshots.yaml` gives the throw-away stack its own media folder (tmpfs):
   it mounts the repository, so it used to write to, and could clean, the dev stack's
   `./media`.

User guide pages to update once the feature is ready (not before, per `AGENTS.md`): the
games list, the game page (sharing, read-only mode), saved videos, and new pages for People,
Profile and Explore, in English and Spanish.

## Decisions

Confirmed on 2026-12-12:

| Question | Decision |
| --- | --- |
| Can an editor save videos on a shared game? | Yes, counted in the editor's quota; the game owner can delete them |
| Can viewers see a shared game's videos? | Yes, all of them; publishing is only needed for users without a share |
| Do viewers get every hand of a shared or public game? | Yes (see non-goals) |
| Can a game be published before the hand ends? | Yes, with a warning |
| Does publishing a game publish its videos? | No, but the publish dialog offers it |
| Is every active user in the directory? | Yes: accounts are admin-created, it is a closed community. An opt-out can follow |
| Who sets the `username`? | Admins, for now. Users edit name, bio and photo |
| Can users copy a public game into their own games? | Yes, as a Should (F8.17); a copy keeps a link to the original |

Confirmed on 2026-12-13 (PR 4–6):

| Question | Decision |
| --- | --- |
| Who is a co-author? | An explicit list: the owner ticks people who already have an edit share |
| What does a user's rating include? | Ratings of their public games (owned or co-authored) and of the public videos they saved |
| Sample data? | A new script and `make sample`; `seed_demo.py` stays for the screenshots |
| Who edits a description? | Owner and editors (it is content); the title stays owner-only |
| Can authors rate their own content? | No |
| Are ratings shown on private items? | Only to authors and admins; kept for when the item is republished |
| Flags? | SVGs from `country-flag-icons`, not emoji (Windows does not draw emoji flags) |
| Markdown images? | Not rendered, so a description loads nothing from other sites: rich formatting only |
| *Best rated* order? | A weighted (Bayesian) score from the start, not a plain average |
| Is the city and country public? | Yes, to every user, like the bio |

## Alternatives considered

- **`is_public` booleans.** Simpler today, but paid content would need a second flag and
  every check would combine them. Rejected for the enum.
- **Share links** ("anyone with the link can view"). Easy to leak and hard to revoke per
  person; the request names users. Could follow as another grantee type.
- **A generic `permissions` table** for games, videos and future channels. More flexible,
  but nothing needs per-video shares today, and videos already follow their game. Kept to
  `game_shares`.
- **Storing avatars in Postgres.** Small files, but the media storage exists and moves to
  S3 with the videos. Rejected.
- **A WYSIWYG editor** (TipTap, Lexical) for descriptions. Heavier, and it stores HTML or
  its own JSON; plain Markdown in a textarea is what users of a learning site expect and is
  easy to keep safe. Rejected.
- **Splitting a rating among co-authors** (a 5 for two authors counts 2.5 each). Rejected:
  the request says co-authors are considered equally, and an average does not need it.
- **One `ratings` table with a target type.** No real foreign keys, so cascades need code.
  Rejected for two tables.
- **Accent-insensitive search with `unaccent`.** Postgres only; the SQLite tests would
  disagree. Rejected for `name_search`.

## Implementation notes

### PR 1: access policy and sharing

- `core/access.py` replaces `_get_owned` and `_get_video`. Admins are `owner` of every game
  and video; the game list keeps an *All games* tab for them (`?scope=all`), and *My games*
  is now only their own.
- Renaming is the owner's (`games.owner_only`), but an editor may send an unchanged title, so
  a full `PATCH` from the setup form works for them.
- Video rows carry `access` (`owner` or `view`): the list hides rename and delete for
  videos the user may only watch. A viewer can still export a video or record a commentary,
  but only download it: the *Save* step is replaced by *Download*.
- `name_search` is filled by a SQLAlchemy `before_insert` / `before_update` listener on
  `User`, so the admin pages, the CLI and the bootstrap all keep it current. Migration
  `0008` fills it for existing users with a copy of the fold function.
- Deleting a game or a user deletes the shares explicitly as well, for SQLite.
- Fixed on the way: `NativeSelect` (Untitled UI) labelled every select by its own id, so an
  `aria-label` was ignored and the label and the select shared one id.

### PR 2: profiles and people

- `User` gains `bio`, `avatar_key` and `avatar_version`; `avatar_url` is a model property
  (`/api/users/<id>/avatar?v=<version>`), so every schema built from a user carries it.
- The photo endpoints live in `api/users.py` (`me_router` for `/auth/me/avatar`). Uploads are
  multipart; at most `FOURDOM_AVATAR_MAX_MB` (5) before re-encoding. `core/images.py` refuses
  anything but JPEG, PNG or WebP and anything over 4096 px a side before decoding, turns the
  picture upright (EXIF), centre-crops it square and writes a 512 px WebP with no metadata,
  keeping transparency.
- The browser crops first (`utils/crop.ts`, tested; drag and zoom on a canvas, no new
  dependency) and uploads a 512 px JPEG; the server's crop is a fallback for API clients.
- `prune-media` also removes photo files no user points to. Deleting a user deletes their
  photo.
- Inactive users are left out of the directory and their profiles answer 404, except to
  admins.
- The profile page has no content lists yet: published games and videos come with PR 3.
- Test fixtures shared across modules (`media`, `people`) moved to `tests/conftest.py`, and
  helpers to `tests/helpers.py`.

### PR 3: publishing

- `Audience` is a Postgres enum shared by `games` and `videos` (migration `0010`, created once
  with `create_type=False` on the columns), so a `channel` value can be added later.
- Both tables gain `title_search` (folded like `name_search`, filled by model listeners and
  backfilled by the migration), so *Explore* searches titles without accents. `games` gains
  `copied_from_id` (`SET NULL` when the original is deleted); `videos` gains `has_poster`.
- The poster is a separate `PUT` after the upload, not a part of it: the upload stays a raw
  MP4 body, and a failed poster does not lose the video (best effort, `domino/video/poster.ts`).
- `GET /games/{id}/videos` lists only the videos the caller may watch, so a public game does
  not reveal its private videos.
- *Copy* (`POST /games/{id}/copy`) is for a public game or one the user may edit; the copy is
  private, owned by the caller, keeps the title, and links back to the original
  (`copied_from`) only while the caller may still open it.
- The profile page reuses Explore's list (`PublishedList`) with `owner=<id>`; its tabs show
  the counts that `GET /users/{id}` now returns.
- The video page caps the player at 70 % of the window height, so the title and actions stay
  in view for landscape and portrait videos alike.

### PR 4: profile location and game description

- `users.city`, `users.country` (indexed, for the People filter) and `games.description`
  in migration `0011`. An unknown country code is a plain 422 (schema validation), like a
  bio that is too long, so no new error code.
- The country list is copied to `frontend/src/i18n/countries.json` by
  `scripts/export_countries.py` and checked by a test, like the error codes.
- Flags: a lazy `import.meta.glob` over `country-flag-icons/3x2/*.svg`, so each flag is a
  tiny chunk fetched the first time it is drawn. A test checks every country has a flag.
- The country picker is React Aria's `ComboBox` styled like the kit's inputs (the kit copy
  has no combobox); its filter ignores accents and case.
- The description is shown in an *About this game* card under the table, on every tab,
  folded above 240 px. Owners and editors write it in a modal with the editor; with no
  description they see an invitation to add one, viewers see nothing.
- Toolbar actions are pure functions (`utils/markdownEdit.ts`, tested): wrap and unwrap,
  link with the URL selected, line prefixes with numbered lists. Ctrl+B, Ctrl+I and Ctrl+K.
- `react-markdown` escapes raw HTML (shown as text), images render their alt text, links
  open in a new tab with `noopener noreferrer nofollow`, `javascript:` URLs are dropped.
  Tested with `renderToStaticMarkup`; vitest now also runs `*.test.tsx`.
- Card excerpts are made by the server (`core/markdown.py`, 160 characters at a word).

### PR 5: co-authors and ratings

- `game_shares.co_author`, `game_ratings`, `video_ratings` (migration `0012`, with a `CHECK`
  on 1..5 stars). The routers also delete ratings explicitly when a game, video or user goes,
  for SQLite.
- `PUT /shares/{user}` takes `co_author`; left out it is kept, a view share clears it, and
  `co_author: true` with `view` is a 422 (`shares.co_author_needs_edit`). Crediting a
  co-author deletes a rating they had given the game.
- `ItemRating` adds `can_rate`, so the UI asks the server instead of repeating the rules.
  Rating endpoints answer the whole game or video, so the page refreshes in one step.
- Games carry `authors` (owner, then co-authors by name); `owner` stays for older code.
- The user rating is one `UNION ALL` of (author, stars) over public content, grouped by
  user; the directory computes it for the page of users in one query.
- *Best rated*: the mean `m` is read first (one scalar query), then the list joins a grouped
  subquery and orders by `(C·m + Σ) / (C + n)`; unrated last, then more ratings, then newest.
  A test checks the order against hand-computed scores.
- UI: `StarRating.tsx` has `Stars` (fractional, for reading), `RatingLine` (cards,
  profiles, people), `StarInput` (a React Aria radio group: arrow keys, hover preview) and
  `RatingPanel` (game and video pages). Averages use `fmt.decimal` (one decimal, localised).
- The header badge of a public game the viewer can only view reads "By … · view only",
  not "Shared by …": the API gives the same `view` access for a view share and for a public
  game, and on a public game "by" is true either way.
