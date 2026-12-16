# Access policy: roles, publishing, ratings and login tracking

Status: agreed rules, implemented (see the end) · Last updated: 2026-12-16 ·
Supersedes, where they differ: F8.3, F8.7, F8.8, F8.18, F8.19, F8.25, F8.26 and F8.28
in [feature-requirements.md](feature-requirements.md#f8--sharing-publishing-and-profiles)

This is the reference for *who may do what* with a game and its videos. The server enforces
it in one place, `backend/app/core/access.py` (F8.20); the UI only hides what the server
would refuse. When this document and older specs disagree, this document wins.

## Roles on a game

Every user holds at most one role on a game:

| Role       | Who                                                                    |
| ---------- | ---------------------------------------------------------------------- |
| **Owner**  | The user who created the game. Exactly one per game; it never changes. |
| **Editor** | A user the owner shared the game with, with *edit* permission.         |
| **Viewer** | A user the owner shared the game with, with *view* permission, **or** any user when the game is public, **or** any admin. |
| *(none)*   | Anyone else: the game does not exist for them (404).                   |

- **Editors are co-authors.** There is no separate co-author flag: every editor is credited
  as an author of the game, together with the owner. The authors of a game are its owner and
  all its editors. Removing the edit share (or turning it into a view share) removes the
  authorship.
- **Publishing makes every user a viewer.** It never grants editing. A shared editor stays
  an editor when the game is public.
- **Admins are always viewers** of every game and every video, private or public, shared
  with them or not. On top of that they hold moderation rights (see [Admins](#admins)). On
  games they own or edit themselves, admins act with that role, like any user.

"Owner" in this document always means the **game's owner**. The *bootstrap admin* (the
`is_owner` account flag from `.env`) is a different thing: it only governs accounts.

## What each role may do on a game

| Action                                                              | Owner | Editor | Viewer | Admin ³ |
| ------------------------------------------------------------------- | :---: | :----: | :----: | :-----: |
| See the game, its setup, moves and description                      |  ✓    |   ✓    |   ✓    |   ✓     |
| Replay: play/pause, step back and forward, go to start or end       |  ✓    |   ✓    |   ✓    |   ✓     |
| Download (export) a video, SVG or PNG to their device               |  ✓    |   ✓    |   ✓    |   ✓     |
| Change the setup (players, hands, first player, rules)              |  ✓    |   ✓    |   ✗    |   ✗     |
| Record, edit or undo moves and thinking times                       |  ✓    |   ✓    |   ✗    |   ✗     |
| Change the title                                                    |  ✓    |   ✓    |   ✗    |   ✗     |
| Change the description                                              |  ✓    |   ✓    |   ✗    |   ✗     |
| Change and save the display settings                                |  ✓    |   ✓    |   ✗ ¹  |   ✗     |
| Record and save a video (with or without commentary)                |  ✓    |   ✓    |   ✗    |   ✗     |
| Change a saved video (poster, cover, file) ⁵                        |  ✓    |   ✓    |   ✗    |   ✗     |
| Copy the game into their own games (F8.17)                          |  ✓    |   ✓    |   ✗    |   ✗     |
| **Export** the game to a file, with its videos ⁶                    |  ✓    |   ✗    |   ✗    |   ✓     |
| **Share** the game, change or remove shares                         |  ✓    |   ✗    |   ✗    |   ✗     |
| **Publish** the game (immediate, never reviewed)                    |  ✓    |   ✗    |   ✗    |   ✗     |
| **Unpublish** the game                                              |  ✓    |   ✗    |   ✗    |   ✓     |
| **Request publication** of a video, or **withdraw** the request     |  ✓    |   ✗    |   ✗    |   ✗     |
| **Accept or reject** (with a reason) a video's publication request  |  ✗    |   ✗    |   ✗    |   ✓     |
| **Unpublish** a video                                               |  ✓    |   ✗    |   ✗    |   ✓     |
| **Delete a video** of the game                                      |  ✓    |   ✗    |   ✗    |   ✓     |
| **Delete** the game                                                 |  ✓    |   ✗    |   ✗    |   ✓     |
| Leave the game (remove their own share, F8.5)                       |  —    |   ✓    |   ✓ ²  |   —     |
| Rate the game or one of its videos (only when public)               |  ✗    |   ✗    |   ✓    |   ✓     |
| Make the game or one of its videos a **Capicúa Pick** (when public) |  ✗    |   ✗    |   ✗    |   ✓     |

¹ A viewer may change display settings locally to look at the game, but nothing is saved
(F8.2). ² Only a viewer with a share; a public game cannot be left. ³ An admin acting on a
game where they have no role of their own. ⁵ Changing a public or pending video sends it
back to review (see below). ⁶ Only for a user an admin switched import and export on for;
admins always may (see [Export and import](#export-and-import)).

In short: **viewers only watch and download**; **editors change everything except sharing,
publishing, unpublishing and deleting**; those are **the owner's**. **Admins see everything
but never change a game**: they only moderate it.

## Export and import

- **Import and export are switched on per user by an admin** (the *Import/export* toggle on
  the admin page; any admin, for any account they may edit). They are off for new accounts.
  **Admins always have them.** Without them, both answer 403 `archives.not_enabled` and the
  UI shows neither button. Switching them off again only stops future exports and imports:
  games already imported stay.
- **The game's owner exports** a game, and **any admin exports any game** (moderation, like
  deleting: an admin needs no role on it). The export is a ZIP file with a manifest (`manifest.json`), the
  game data (`game.json`: title, description, players, hands, first player, rules, moves and
  display settings) and **every video of the game** (including those an editor saved), each
  with its poster. Editors and viewers cannot export it (403; 404 without access).
  The file says nothing about people: no owner, shares, audience, review or ratings.
- **A user with import and export imports** a game file (`POST /games/import`). It becomes a **new game owned by
  the importer**, with its videos, and **nothing of it is public**: the game and all its
  videos are private, no publication request comes with them, and there are no shares or
  ratings. The importer may then share and publish it like any game of theirs (videos go
  through review as usual).
- Imported videos are saved by the importer and **count in their quota**; an archive whose
  videos do not fit is refused as a whole. A video larger than the per-video limit is refused
  too.
- The import checks everything: the manifest's format and version, the game data (the same
  checks as the API's, and the moves are replayed: an illegal hand is refused), and each
  video's MP4 container and poster. Any error refuses the whole file and stores nothing.
  A thinking time on a move the player was forced to make is dropped, as the editor never
  records one.
- An imported game is unrelated to the game it was exported from: it is not a copy in the
  sense of F8.17 (no *Copied from* link).

## Admins

Admins (`role = admin`) see every game and video, and moderate content and accounts. They
may:

- **delete a game** (with its videos and their files);
- **unpublish a game**;
- **unpublish a video** without deleting it;
- **delete a video**;
- **review video publication requests**: accept, or reject with a reason the owner sees
  (games are never reviewed);
- **block a user** (and unblock them). An admin **cannot block another admin**, and nobody
  can block the bootstrap admin.

They may **not** change a game in any way: no setup, moves, title, description, display,
shares or videos. Creating and deleting accounts and changing roles stay with the bootstrap
admin (`CurrentOwner`), as today.

## Videos

A game can have many videos. Each video belongs to exactly one game and has its own audience,
independent of the game's.

### Visibility

- **Unpublished video** (private, pending review or rejected): visible only to the game's
  owner, editors and viewers **with a share**, and to admins. A public game does **not** make
  its private videos visible: a user who sees the game only because it is public does not
  see them.
- **Published video** (public): visible to every user, even when its game is private (the
  game itself then stays hidden: 404).

Who may act on a video follows the role on its game (table above): everyone who can see it
can watch and download it; owner and editors record and change videos; the game's owner and
admins unpublish and delete them.

The **authors of a video** are the authors of its game: the game's owner and editors. They
cannot rate it, and its ratings count towards each of them.

### Publishing a video: request and review

Publishing a game is immediate. Publishing a **video** goes through an admin review:

```text
                ┌──(owner withdraws)──┐
                ▼                     │
 private ──(owner requests)──▶ pending ──(admin accepts)──▶ public
    ▲  ▲                          │                           │
    │  └──(admin rejects, reason)─┘                           │
    │                                                         │
    └────────(owner or admin unpublishes: no review)──────────┤
                                                              │
          pending ◀──(owner or editor changes the video)──────┘
```

1. Only the **game's owner** requests the publication of a video of that game, and may
   **withdraw** a pending request (back to private).
2. While **pending**, the video is still private (visible as above) and listed for admins to
   review.
3. An **admin** accepts (the video becomes public, visible to everyone, and can be rated) or
   **rejects with a reason**. A rejected video is private again; the owner sees the reason
   on the video and may change it and request again.
4. **Unpublishing** a public video needs no review: the game's owner or an admin does it at
   once.
5. **Changing a public or pending video** (new file, poster or cover) sends it back to
   pending: it stops being public until an admin accepts it again. Accepted content is never
   replaced by unreviewed content.

**Games are never reviewed.** The owner publishes a game at once, also after an admin
unpublished it. Only videos go through the request and review above.

### Notifying the owner

The owner learns the outcome of a review (accepted, or rejected with its reason) through an
**in-app notification**; the reason also stays visible on the video until the next
request. Admins find pending requests in their review list. E-mail notifications will come
later: keep the notification an event that other channels can be added to, not UI-only state.

## Capicúa Picks

A *Capicúa Pick* is a game or a video an admin chose as worth seeing. It carries the
platform's seal (`frontend/src/brand/capicua-pick.svg`) wherever it is shown: its cards, its
page, and Explore.

- **Any admin picks** a **public** game or video (409 `picks.not_public` otherwise),
  **their own included** (unlike ratings). Users who are not admins: 403 `auth.admin_only`.
- **Any admin takes a pick back**, whoever picked it and whatever the item's audience.
- **The seal shows only while the item is public.** Unpublishing (or a video going back to
  review) keeps the pick but hides it; publishing again shows it again. Admins still see the
  pick of an item that is not public, to take it back.
- **The game's owner is told** with an in-app notification when their game, or a video of
  it, becomes a pick (not when the pick is taken back, nor when they picked it themselves).
- **Explore** shows, above the list and when no search is typed, the **best rated picks**
  (the *Best rated* order) of the current tab: the top 4. *See all picks* (or the *Picks
  only* button) lists every pick, best rated first. Every list marks picks with the seal.
- A pick belongs to the item: a copy (F8.17) or an imported game is never a pick, and an
  export does not carry it.
- The name is the brand's and is not translated: *Capicúa Pick*, *Capicúa Picks* in every
  language.

## Blocked users

A blocked user (`is_active = false`) cannot log in, and **their content is not available**:
the games they own, and the videos of those games, are hidden from everyone but admins
(404), whether public or shared. Games owned by someone else where the blocked user is an
editor stay available. Unblocking brings everything back as it was.

While the owner is blocked, their games' editors and viewers lose access to those games and
their videos like everyone else, and the ratings of those games and videos stop counting for
everyone, the editors' own profile ratings included. They all come back on unblocking.

Ratings **given** by a blocked user keep counting in averages.

## Login tracking

On every successful login (password, Google or GitHub), the server stores on the user:

- **`last_login_at`**: the time of the login (UTC);
- **`last_login_ip`**: the client's IP address (IPv4 or IPv6);
- **the approximate location of the login**, looked up from the client's IP address:
  country (ISO code), region and city, when known.

Rules:

- **The lookup is local.** The location comes from a public GeoIP database file kept on the
  server, read with a local reader. The user's IP is never sent to an online service.
  Default database: **DB-IP Lite "IP to City"** (free, CC BY 4.0, monthly updates, MMDB
  format, no account needed; its licence asks for an attribution, shown in the admin page).
  MaxMind GeoLite2 City is a drop-in alternative (same format) but needs an account and
  accepts an EULA.
- **The database is optional.** Its path is a setting (`FOURDOM_GEOIP_DB`). Without the file,
  or for private, local or unknown addresses, the time and the IP are stored and the
  location is left empty. A lookup failure never makes a login fail.
- **The client IP** is the connection's address, or the one in `X-Forwarded-For` only when
  the request comes from a trusted proxy (Vite in development, the reverse proxy in
  production). A forged header from anyone else is ignored.
- **Only admins see it** (time, IP and location), in the admin users list, like e-mail addresses and account status
  (F8.16). It never appears on profiles or people cards, and it is unrelated to the profile's
  own city and country (F8.21), which the user chooses. The user does not see their own
  last login either. It is never written to logs or returned outside the admin endpoints.
- Only the **last** login is kept for now; each login overwrites the previous one. A login
  history may come later.

## Ratings

- Only **public** content is rated: a public game, a public video. Rating a private, pending
  or rejected item is refused (409 `ratings.not_public`).
- **Authors never rate their own content** (403 `ratings.own_content`). The authors of a game
  and of its videos are the game's owner and editors.
- Unpublishing keeps the ratings but hides them and stops new ones; they come back when the
  item is published again (F8.30).
- A user's profile rating averages the ratings received by the public games they author
  (owner or editor) and by those games' public videos; every author gets each rating in full
  (F8.28).
- When a user becomes an editor, a rating they gave the game or its videos before is
  deleted, so authors never rate themselves. A user who stops being an editor (share removed
  or turned into a view share) may rate again.

## Errors

- No access at all: **404** (`games.not_found`, `videos.not_found`), as if the item did not
  exist.
- Too little access: **403** (`games.read_only` for a viewer or an admin trying to change a
  game, `games.owner_only` for an editor trying an owner-only action).

## Open questions

None at the moment. Add new ones here rather than deciding them in code.

## Implementation status

Done (step 1, roles; migration `0014_editors_are_authors`):

- **Admins** see every game and video read-only (`view`) and moderate through
  `moderation=True` in `core/access.py`: delete and unpublish games, unpublish and delete
  videos. An admin cannot block another admin (`users.cannot_block_admin`).
- **Editors** rename the game, and rename and change any video of it (poster, cover, file).
- **Co-authors** are every edit share: the `co_author` flag is gone. Becoming an editor
  deletes the ratings the user gave the game and its videos.
- **Video authors** are the game's owner and editors (rating checks, user ratings, profile
  and Explore lists).
- **Videos** are deleted by the game's owner or an admin only, and published by the game's
  owner (still immediately: the review comes in step 2).

Done (step 2, video review; migration `0015_video_reviews`):

- **Publishing a video** is a request (`POST /videos/{id}/publication`, withdrawn with
  `DELETE`) by the game's owner; `PATCH` with `audience: public` answers 409
  `videos.review_required`. The request is on the video (`review`: `pending` or `rejected`,
  `review_reason`, `review_requested_at`, `reviewed_at`, `reviewed_by`).
- **Admins** review on the admin page (`GET /admin/reviews`, `POST /admin/reviews/{id}` with
  `accept` and, to reject, a `reason`). A new picture, cover or file of a public or pending
  video sends it back to pending (the title does not).
- **In-app notifications** (`notifications` table, `GET /notifications`,
  `POST /notifications/read`): the game's owner gets one per review outcome; the bell in the
  header shows them. Everything goes through `core.notifications.notify`, where e-mail will
  be added.

Done (step 3, blocked users; no migration):

- `core/access.py` hides a game whose owner is blocked, and its videos, from everyone but
  admins (404), and `available_games()` / `available_videos()` filter the lists: Explore,
  *Shared with me*, profile counts, user ratings and the *Best rated* order. Games a blocked
  user only edits stay.

Done (step 4, login tracking; migration `0016_last_login`):

- `last_login_at`, `last_login_ip`, `last_login_country`, `last_login_region` and
  `last_login_city` on `User`, set by `core/geoip.py` (`record_login`) after a password login
  and after a Google or GitHub login, never after a failed one.
- `core/geoip.py` reads the MMDB file with `maxminddb`; `FOURDOM_GEOIP_DB` (default
  `geoip/dbip-city-lite.mmdb` at the top of the checkout, git-ignored; empty: no places) and
  `FOURDOM_TRUSTED_PROXIES` (CIDRs whose `X-Forwarded-For` is believed; default loopback and
  private networks) in `config.py` and `.env.example`. `make geoip` downloads the latest
  DB-IP Lite edition (`backend/scripts/download_geoip.py`); run it again monthly to refresh it.
  Vite forwards the client's address (`xfwd`).
- `/admin/users` answers `AdminUserOut` (with the last login); `/auth/me`, profiles and
  every other endpoint keep `UserOut`. The admin page shows a *Last login* column (time,
  place with its flag, IP) and credits DB-IP under the table.

All four steps are implemented.

Done (export and import; no migration):

- `can_import_export` on `User` (migration `0017_import_export`), set by any admin through
  `PATCH /admin/users/{id}`, returned in `UserOut`; `core.access.may_import_export` (the flag,
  or an admin) decides.
- `GET /games/{id}/export` (the owner, or an admin with `moderation=True`) and
  `POST /games/import` (the body is the ZIP file) in `api/archives.py`; the format (version
  1) and its checks are in `core/archive.py`. Errors: `archives.not_enabled`,
  `archives.not_archive`,
  `archives.invalid_archive`, `archives.unsupported_version`, `archives.invalid_game`,
  `archives.invalid_video`, `archives.too_large`, and `videos.quota_exceeded`.
- *Export* on the game page and in a game's row menu (*My games*, and *All games* for
  admins); *Import* on the games page; the *Import/export* column on the admin page. All are
  hidden from users without import and export.

Done (Capicúa Picks; migration `0018_picks`):

- `picked_at` and `picked_by` on `Game` and `Video`; `PUT`/`DELETE /games/{id}/pick` and
  `/videos/{id}/pick` in `api/picks.py`, checked by `core.access.check_may_pick` /
  `check_may_unpick`. Outputs carry `pick` (the seal), `picked_at`, `can_pick` and
  `can_unpick` (`core.access.pick_fields`). Notifications `game_picked` and `video_picked`.
- `GET /explore/games` and `/explore/videos` take `picked=true`; Explore's shelf asks for the
  top 4 with `sort=rating` (`TOP_PICKS` in `ExplorePage.tsx`).
- The seal is `brand/capicua-pick.svg` (`PICK_SEAL_URL`), shown by `components/PickSeal.tsx`.
