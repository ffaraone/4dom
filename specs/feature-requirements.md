# 4dom — Feature requirements

Last updated: 2026-12-12

## Overview

4dom grows from a hand recorder into a place to watch, play and teach international domino for pairs, in eight features delivered in four phases. Each feature below has an ID (F1 to F8), user stories, numbered requirements (F1.1, F1.2, …) and acceptance criteria, so it can be split into issues as written.

Priorities: **Must** = required for the feature to ship; **Should** = expected, can slip to a follow-up; **Could** = nice to have.

| ID | Feature | What it delivers | Phase | Depends on |
| --- | --- | --- | --- | --- |
| F1 | Multi-language UI | Every screen translatable; Spanish shipped first | 1 | none |
| F2 | Tile visibility | Choose which players' hands are shown or hidden | 1 | none |
| F3 | Replay | Play a hand back move by move with playback controls, speed and thinking time | 2 | F2 |
| F4 | Video export | Export a replay as a short video, optionally with a commentator in picture-in-picture and audio | 2 | F3 |
| F8 | Sharing, publishing and profiles | Share a game with users (view or edit), publish games and videos to everyone, user profiles and a people directory | 2 | F4 |
| F5 | Play against robots | A user plays a live hand with up to three rule-based robots | 3 | engine |
| F6 | Teachable robots | A human tells a robot which move was wrong and why; the robot changes its play | 3 | F5, F3 |
| F7 | Teaching platform | Classes, lessons and live sessions with audio and video between teacher and students | 4 | F3, F5, F6 |

Out of scope for this document: self sign-up (accounts stay admin-created), payments, and native mobile apps. F8 prepares for paid content (channels) without building it.

## F1 — Multi-language UI (Spanish first)

Every word the app shows comes from a translation catalogue, and Spanish is the first language added beside English.

**User stories**

- As a Spanish-speaking player, I use the whole app in Spanish.
- As a user, my language choice follows me to any device I log in from.
- As a maintainer, I add a language by adding one catalogue file, without touching components.

**Requirements**

| ID | Priority | Requirement |
| --- | --- | --- |
| F1.1 | Must | All UI strings (pages, buttons, errors, empty states, table labels drawn in the SVG, legend) come from a catalogue keyed by message ID. No user-visible literal stays in components. |
| F1.2 | Must | English (`en`) and Spanish of Spain (`es-ES`) catalogues ship complete. A missing key falls back to English and is reported by a test. |
| F1.3 | Must | Language is chosen in a selector in the top bar (on the login card before login) and stored on the user (new `language` column). Before login it comes from the browser, then defaults to English. |
| F1.4 | Must | Dates, numbers and plurals are formatted per locale (`Intl`). |
| F1.5 | Must | Backend error messages are returned as stable codes (for example `not_invited`, `illegal_move`), and the frontend translates them. |
| F1.6 | Should | Exported SVG/PNG/video use the language of the user who exports. |
| F1.7 | Should | Domino vocabulary is reviewed by a native Spanish domino player from Spain (for example *cierre*, *capicúa*, *paso*, *doble*). |
| F1.8 | Should | The user guide (MkDocs) is published in Spanish too. |
| F1.9 | Must | Thinking-time letters (N, S, M, L) are the same in every language; the legend that explains them is translated. |

**Acceptance criteria**

- Switching to Spanish changes every visible string on every page with no reload, and the choice survives logout and login.
- A CI check fails when a component contains an untranslated literal or a catalogue misses a key.
- No layout breaks with Spanish text, which runs about 20% longer than English.

## F2 — Tile visibility per player

The user picks, for each of the four seats, whether that player's hand is shown face up or face down. Today the only option is all hands or none (`show_hands`).

**User stories**

- As a learner, I show only my own hand and my partner's hidden, to practise reading the game as I would at the table.
- As a teacher, I hide the opponents' hands, ask "what would you play?", then reveal them.
- As a viewer of a replay or video, I see the hand from one player's point of view.

**Requirements**

| ID | Priority | Requirement |
| --- | --- | --- |
| F2.1 | Must | Four toggles (south, east, north, west) in the display settings, stored in the game's `layout` as `visible_hands: [bool, bool, bool, bool]`. Default: all visible. |
| F2.2 | Must | A hidden hand is drawn as face-down tile backs, so the number of tiles left stays visible. |
| F2.3 | Must | Presets: *all*, *none*, *one player's view* (that seat only) and *one pair's view* (that seat and partner). |
| F2.4 | Must | Visibility applies to the table, the SVG/PNG export, the replay (F3) and the video (F4). |
| F2.5 | Should | A *reveal* button shows all hands for a moment without changing the saved setting. |
| F2.6 | Should | Tiles already played stay visible on the table whatever the setting. |
| F2.7 | Could | Per-viewer visibility: in a class (F7), the teacher decides what each student sees. |

**Acceptance criteria**

- Hiding east shows seven tile backs at east, and their count drops as east plays.
- The setting is saved with the game and appears the same after reload and in exports.
- Recording moves on the Play tab still works when hands are hidden: the Play tab always shows every hand.

## F3 — Replay with playback controls

Any recorded hand can be played back move by move, at a chosen speed. Each move waits in proportion to the thinking time the player took.

**User stories**

- As a learner, I watch a hand unfold at the pace it was played, so long thoughts stand out.
- As a teacher, I pause on a move, step back and forward, and discuss the position.
- As a user, I send a link that opens the replay at move 12.

**Requirements**

| ID | Priority | Requirement |
| --- | --- | --- |
| F3.1 | Must | Controls: play/pause, step back, step forward, go to start, go to end, and a scrubber with one tick per move (passes included). |
| F3.2 | Must | Speed: 0.5×, 1×, 1.5×, 2×, 4×. |
| F3.3 | Must | Thinking time sets the pause before each move. Durations at 1× live in the user's settings, with defaults N = 1 s, S = 2 s, M = 4 s, L = 8 s. A *uniform pace* switch ignores thinking time. |
| F3.4 | Must | The state at move *n* is computed from the moves (`engine.replay` of the first *n* moves, or the same logic on the client). Nothing new is stored. |
| F3.5 | Must | During the pause the current player is highlighted and a countdown shows their thinking level. The tile then moves from the hand to its place; a pass is announced on the player's label. |
| F3.6 | Must | Keyboard: space = play/pause, ←/→ = step, Home/End = start/end. |
| F3.7 | Must | Hand visibility (F2) applies during the replay. |
| F3.8 | Should | A URL parameter (`?move=12`) opens the replay at that move. |
| F3.9 | Should | The end of the hand shows the result: domino or blocked, and the winning pair, as the engine reports it. |
| F3.10 | Could | Bookmarks: the user marks moves with a short note, shown on the scrubber. |

**Acceptance criteria**

- At 1× with default durations, a move marked L is preceded by an 8 s pause, and at 2× by a 4 s pause.
- Stepping back and forward always shows the same table as the Display tab at that move.
- A 28-move hand replays without dropped frames on a mid-range phone.

## F4 — Video export with commentator

A replay (F3) can be exported as a short video file. The user can optionally record themselves commenting on it, with camera in picture-in-picture (PIP) and microphone audio, while it plays.

**User stories**

- As a player, I export a hand as an MP4 and send it on WhatsApp.
- As a teacher, I record a 3-minute lesson: the replay fills the frame, my face sits in a corner, and my voice explains each move.
- As a commentator, I pause the replay to explain a move, and the pause is part of the video.

**Requirements — plain export**

| ID | Priority | Requirement |
| --- | --- | --- |
| F4.1 | Must | Export the replay with the current speed, thinking-time setting and hand visibility (F2). |
| F4.2 | Must | Choose a range of moves (from move *a* to move *b*) to keep the video short. |
| F4.3 | Must | Output MP4 (H.264 + AAC), the format phones and messaging apps play everywhere. Landscape 1920×1080 and portrait 1080×1920 (the table rotated to fit). |
| F4.4 | Must | A progress bar, a cancel button, and the file downloaded at the end. |
| F4.5 | Should | Title card with player names and date, and an end card with the result. |
| F4.6 | Should | Optional captions that name each move ("East plays 6-4 on the left, thought: long"), in the user's language (F1). |

**Requirements — commentator (PIP and audio)**

| ID | Priority | Requirement |
| --- | --- | --- |
| F4.7 | Must | *Record with commentary* mode: the browser asks for camera and microphone; the user can choose microphone only (voice-over). |
| F4.8 | Must | The replay plays live while recording. The commentator has every playback control of the Replay tab (play, pause, step back and forward, start, end, scrubber, speed, reveal, and their keys); the video keeps what was on screen, pauses and jumps included. |
| F4.9 | Must | The camera shows as a PIP in a corner of the user's choice, rectangle or circle, at 3 sizes, and can be moved before recording starts. |
| F4.10 | Must | A preview before saving, with *retake* and *save*. |
| F4.11 | Must | Nothing is uploaded unless the user saves to the server (F4.13). Plain download stays on the device. |
| F4.12 | Should | A maximum length (proposed: 10 minutes), shown as a countdown. |
| F4.13 | Must | Save the video to the game on the server, so it can be watched and downloaded again any number of times, and later shared with a class (F7). Needs a storage limit per user and a retention policy. |
| F4.14 | Could | Draw on the table while recording (arrows, circles) to point at tiles. |

**Requirements — cover**

| ID | Priority | Requirement |
| --- | --- | --- |
| F4.15 | Must | The author can upload a picture as the video's **cover**: it fills the first 3 seconds of the video (in place of the title card) and is the video's picture in the catalogue (F8.11). Only the logo is added on top. |
| F4.16 | Must | Without an upload, a cover is **generated**: a background picture picked at random from a small set of freely licensed domino photos, the author's avatar (photo or initials), the title, the pairs, the date and the logo. The author can also choose **no cover** (the video starts on the table, as today). |
| F4.17 | Should | Before recording or exporting, the author can pick another background for a generated cover (*shuffle*) and sees a preview of the cover. |
| F4.18 | Must | The cover of a saved video can be **changed**: the first 3 seconds of the file are replaced in the browser, the rest of the video and its sound are kept as they are, and the new file and picture replace the old ones on the server. Only videos saved with a cover can change it. |

**Acceptance criteria**

- A 20-move export at 2× produces an MP4 that plays on iOS, Android and WhatsApp, with no drift between table and audio.
- In a commentary recording, the voice stays in sync with the camera and the replay for the whole video.
- Denying the camera still allows a voice-only recording.

**Technical note**: two options to decide in phase 2. Recording in the browser (canvas + `MediaRecorder`) needs no server work but produces WebM on most browsers, so it needs a conversion to MP4. Rendering on the server with `ffmpeg` gives reliable MP4 but cannot capture a live commentator by itself, so the browser would upload the camera and audio track and the server would merge them.

## F8 — Sharing, publishing and profiles

Users share their games with other users, publish games and videos for everyone, and get a
public profile. Added after the original plan, in phase 2. Paid content (channels of
lessons that other users pay to access) is a later phase; F8 must not make it harder.

**User stories**

- As a player, I share a hand with my partner so we can both look at it, or both record it.
- As a teacher, I publish a game and my commentary video so every user can learn from it.
- As a user, I find another player by name, see their photo and bio, and browse what they
  have published.
- As an admin, I can always see and, if needed, unpublish any content.
- As a future creator, I will be able to put my lessons in a paid channel without
  republishing them.

> **Roles and permissions** (owner, editor, viewer, publishing, ratings) are restated in
> [access-policy.md](access-policy.md) (2026-12-15). Where it differs from F8.3, F8.7, F8.8,
> F8.18, F8.19, F8.25, F8.26 or F8.28 below, it wins: editors may rename, every editor
> is a co-author (and an author of the game's videos), only the owner (or an admin) deletes
> videos, publishing a video needs an admin's approval, admins see everything and moderate
> but never edit games, and a blocked user's content is hidden.

**Requirements — sharing**

| ID | Priority | Requirement |
| --- | --- | --- |
| F8.1 | Must | The owner shares a game with named users, each with *view* or *edit* permission, and changes or removes a share at any time. |
| F8.2 | Must | A viewer sees the game, its replay and its videos and can export it to their device, but cannot change anything on the server. Display settings they change are not saved. |
| F8.3 | Must | An editor does what the owner does (setup, moves, thinking, display, saving videos) except delete, share, publish and rename. |
| F8.4 | Must | The games list has *My games* and *Shared with me*, with the owner and the permission on each shared game. |
| F8.5 | Must | A user can leave a game shared with them. |
| F8.6 | Must | Two editors cannot append a move to a position one of them has not seen: a stale move is refused and the page reloads the game. |

**Requirements — publishing**

| ID | Priority | Requirement |
| --- | --- | --- |
| F8.7 | Must | The owner publishes or unpublishes a game. A published game is visible to every user and read-only for anyone the owner has not given an edit share. |
| F8.8 | Must | The owner publishes or unpublishes a saved video, with or without commentary, on its own: a published video of a private game can be watched without access to the game. |
| F8.9 | Must | An *Explore* page lists published games and videos, newest first, with a search by title. |
| F8.10 | Must | Unpublishing takes effect at once, video files included. |
| F8.11 | Should | Video cards show a poster frame saved with the video. |

**Requirements — people and profiles**

| ID | Priority | Requirement |
| --- | --- | --- |
| F8.12 | Must | Every user has a profile: name, optional username, a bio (up to 500 characters) and a profile photo, all editable by the user except the username. |
| F8.13 | Must | The photo is cropped square in the browser and re-encoded by the server, removing all metadata (location included). |
| F8.14 | Must | A *People* page lists active users and searches them by name or username, ignoring case and accents. |
| F8.15 | Must | A profile page shows the user's published games and videos. |
| F8.16 | Must | E-mail addresses, roles and account status are visible to admins only. |
| F8.17 | Should | A user copies a game they may edit (their own, or one shared with them to edit) into their own games, keeping a link to the original. Viewers of a game (read-only share, published) cannot copy it. |

**Requirements — admins and future channels**

| ID | Priority | Requirement |
| --- | --- | --- |
| F8.18 | Must | Admins can unpublish any game or video. |
| F8.19 | Must | Admins see and change all content, published, shared or private. |
| F8.20 | Must | One access policy decides who sees what, for single items, lists and files, so paid channels can be added in one place. Published state is an audience (`private`, `public`, later `channel`), not a flag. |

**Requirements — profile location, game descriptions, ratings and sample data** (added
2026-12-13)

| ID | Priority | Requirement |
| --- | --- | --- |
| F8.21 | Must | A profile has an optional city (free text) and an optional country (chosen from a list). The country shows as a flag with its name, on the profile and on people cards. |
| F8.22 | Should | The People page filters by country. |
| F8.23 | Must | A game has an optional description in Markdown (up to 10,000 characters), written in an editor with a toolbar and a preview. The owner and editors change it at any time, moves or not. |
| F8.24 | Must | The description is shown, rendered, on the game page to everyone who can see the game. Raw HTML in it is never rendered. Cards show a plain-text excerpt. |
| F8.25 | Must | The owner marks people with an edit share as **co-authors** of a game. Co-authors are shown with the owner on cards and the game page. Removing the edit share removes the co-authorship. |
| F8.26 | Must | A user rates a public game or a public video from 1 to 5 stars, changes or removes the rating. Authors (a game's owner and co-authors, a video's saver) cannot rate their own content. |
| F8.27 | Must | Games and videos show their average rating and number of ratings, and the user's own rating. |
| F8.28 | Must | A user's rating is the average of every rating received by the public games they own or co-author and the public videos they saved. Every author of a game gets each of its ratings in full. It is shown on the profile and people cards. |
| F8.29 | Should | *Explore* sorts by newest or by best rated. |
| F8.30 | Must | Unpublishing keeps the ratings but hides them and stops new ones; they come back with the content. |
| F8.31 | Must | A script loads sample data for development and demos: users with profiles, finished games with descriptions, shares, co-authors, published games and videos, and ratings. It refuses to run against a non-local server without an explicit flag. |

**Acceptance criteria**

- A viewer's attempt to record a move gets 403, and a user with no share and no published
  game gets 404, as today.
- A stranger can watch a published commentary video of a private game, but opening the game
  answers 404.
- Searching "jose" finds "José".
- An uploaded photo with GPS data in its EXIF is served without it.
- After unpublishing, a stranger's next request for the video file fails.
- A description containing `<script>` shows it as text, not as a tag.
- A co-author's profile rating includes the ratings of the games they co-authored.
- An author trying to rate their own game gets 403.

## F5 — Play against robots

A new *play* mode deals a hand and lets a user play one seat live while robots play the other three. Robots follow an explicit, ordered set of rules, and every robot move records which rule chose it.

**User stories**

- As a learner, I play a full hand with a robot partner against two robot opponents, at a level that matches me.
- As a learner, after the hand I see why each robot played what it played.
- As a user, I find my robot games in my games list and replay them like recorded ones.

**Requirements — game mode**

| ID | Priority | Requirement |
| --- | --- | --- |
| F5.1 | Must | *New game against robots*: choose the human's seat, a level for each robot, and who opens (by the usual rule or random). The server deals the 28 tiles at random. |
| F5.2 | Must | The human sees only their own hand. Other hands are face down (F2) until the hand ends, then all are revealed. |
| F5.3 | Must | Robots see only what a human at their seat would see: their own hand, the table, and who passed on which numbers. A test enforces that the robot API receives no other hand. |
| F5.4 | Must | Robot moves are validated by the same engine as human moves, and stored in the same `moves` list, so replay (F3) and export (F4) work unchanged. |
| F5.5 | Must | Robots take a short, readable delay before each move, and each move gets a thinking level (N/S/M/L) from how hard the choice was. |
| F5.6 | Should | Matches: hands are chained until a pair reaches a target score (proposed: 100 or 200, to be confirmed with the house rules). |
| F5.7 | Could | Mixed tables: two humans and two robots, with each human on their own device. Needs live updates (shared with F7). |

**Requirements — robot rules**

| ID | Priority | Requirement |
| --- | --- | --- |
| F5.8 | Must | A robot is an ordered list of rules. Each rule scores or filters the legal moves; the first rule that decides picks the move, and ties go to the next rule. |
| F5.9 | Must | Each robot move stores the rule that decided it and a one-line reason, for example "keeps the 5s, which my partner played twice". |
| F5.10 | Must | A starter rule set, written with domino players. Candidate rules: play a double when it is safe; get rid of heavy tiles; keep variety of numbers in hand; play on numbers an opponent passed on; do not close a number my partner is playing; open with the tile that keeps most options. |
| F5.11 | Must | Levels by rule set: *beginner* (few rules, some random choices), *intermediate*, *advanced* (full set, reasons about passes and tiles counted). |
| F5.12 | Should | Rules live in versioned data (a rule set has a name and version), not hard-coded, so F6 can change them and older games keep the version they were played with. |

**Acceptance criteria**

- A robot never plays an illegal tile, and over 10,000 simulated hands no robot reads a hidden hand.
- An advanced pair beats a random-move pair in more than 80% of 1,000 simulated hands. A beginner pair wins less often than an advanced pair.
- Every robot move in a finished game shows its rule and reason on the Display tab.

## F6 — Teachable robots

Robots learn the way a person learns from a coach. A human reviews a robot's game, marks a move as a mistake, shows the better move and explains why. The robot turns the explanation into a lesson it applies from then on, and it can say which lesson drove a later move.

**User stories**

- As a coach, I stop a replay on a robot's move, say "wrong: you should have played the 5-5 because your partner was short of 5s", and the robot plays better in that kind of position.
- As a coach, I see everything my robot has learned, edit a lesson, or remove one.
- As a learner, when a robot plays, I can ask "why?" and get the rule or the lesson, with the name of the person who taught it.

**The learning loop**

1. The coach replays a game (F3) and opens *Correct this move* on a robot move.
2. The coach picks the better legal move and writes or speaks the reason, in any supported language (F1).
3. The system proposes a lesson: a *condition* (when it applies, in terms the robot can check: numbers passed, tiles counted, ends open, partner's plays) and a *preference* (what to play instead).
4. The coach confirms or edits the condition in plain words.
5. The lesson is tested before it is accepted (F6.6). If it passes, it goes into a new version of that robot's rule set.
6. In later games the robot applies the lesson, and the move's reason names it.

**Requirements**

| ID | Priority | Requirement |
| --- | --- | --- |
| F6.1 | Must | A lesson stores: the position (game and move), the robot's move, the better move, the coach's words, the structured condition and preference, the author and the date. |
| F6.2 | Must | Turning the coach's words into a condition uses a language model, and the coach always confirms the result. A lesson is never applied unconfirmed. |
| F6.3 | Must | Conditions are built only from facts the robot may know (F5.3), so lessons cannot make a robot cheat. |
| F6.4 | Must | Each robot is a named *student* with its own rule set and lessons. A coach can start a new robot from a base rule set or copy an existing robot. |
| F6.5 | Must | A lesson list per robot: view, edit, disable, delete, with the version history of the rule set. |
| F6.6 | Must | Regression check: every accepted lesson's position becomes a test ("in this position, play this move"). A new lesson that breaks an older one is shown to the coach as a conflict to resolve. |
| F6.7 | Should | A strength check: before and after a lesson, the robot plays a batch of simulated hands against a reference robot, and the coach sees the change in win rate. |
| F6.8 | Should | The robot asks: when its top two moves score nearly the same, it flags the move for the coach to review after the game. |
| F6.9 | Could | Learning by watching: the robot proposes lessons from recorded human games, where an expert's move differs from the robot's choice. The coach approves each one. |
| F6.10 | Could | Sharing: a coach publishes a robot so other users can play against it or copy it. |

**Acceptance criteria**

- After the coach accepts a lesson, the robot plays the better move in the original position and in a test position that meets the same condition.
- Removing the lesson brings the old behaviour back.
- Every robot move made because of a lesson names the lesson and its author.

## F7 — Teaching platform with live sessions

Teachers run classes in 4dom. They assign hands, exercises and robot games to students, and hold live sessions where everyone sees the same table while the teacher talks to the class by audio and video.

**User stories**

- As a teacher, I create a class, add my students and assign them a set of hands to study before Thursday.
- As a teacher, I run a live session: I control the shared replay, I talk and show my camera, and students ask questions by voice or chat.
- As a student, I answer "which tile would you play?" on a position, and see how the class answered.
- As a teacher, I see each student's progress on exercises and robot games.

**Requirements — classes and content**

| ID | Priority | Requirement |
| --- | --- | --- |
| F7.1 | Must | A new `teacher` role beside `user` and `admin`. Teachers create classes; a class has a name, a teacher (or several) and students. |
| F7.2 | Must | Teachers can see and share games with their classes. Today's rule (users only see their own games) gains one exception: games shared with a class the user belongs to. |
| F7.3 | Must | Exercises: a position (a game at move *n*, with hands hidden per F2) and the question "what do you play?". The answer is graded against the move the teacher marks as correct, with the teacher's explanation shown afterwards. |
| F7.4 | Must | Assignments: a list of games to replay, exercises and robot games (F5), with a due date. |
| F7.5 | Must | A progress view per student and per class: exercises done, correct answers, robot games played and won. |
| F7.6 | Should | Lessons: an ordered set of replays (with the teacher's recorded commentary, F4), exercises and notes, reusable across classes. |
| F7.7 | Could | Students teach their own robot (F6) as an exercise, and the teacher reviews the lessons they wrote. |

**Requirements — live sessions**

| ID | Priority | Requirement |
| --- | --- | --- |
| F7.8 | Must | A live session belongs to a class, is started by the teacher, and students join from a link. |
| F7.9 | Must | Shared table: the teacher drives the replay (F3) and the hand visibility (F2); every student's table follows within 1 second. |
| F7.10 | Must | Audio and video: the teacher's camera and microphone go to all students; students are muted by default and can raise a hand; the teacher can unmute a student. |
| F7.11 | Must | Text chat in the session. |
| F7.12 | Must | Live poll: the teacher pauses on a move and asks "what would you play?"; students click a tile; the teacher reveals the results as a heat map on the hand. |
| F7.13 | Should | The teacher hands control of the table to a student, and takes it back. |
| F7.14 | Should | A session can be recorded (table, teacher's video and all audio) and attached to the class, reusing F4. Every participant is told when recording starts. |
| F7.15 | Should | Up to 20 participants per session in the first version (to confirm). |
| F7.16 | Could | A live game: four people (or people and robots) play a hand together while the teacher watches and comments. |

**Acceptance criteria**

- 20 students on ordinary home connections follow the shared table with under 1 s of delay, and hear the teacher with under 500 ms of audio delay.
- A student who joins late sees the table at the teacher's current move.
- A student cannot see a hidden hand the teacher has not revealed, even by inspecting the page.

**Technical note**: audio and video use WebRTC, which needs a media server (SFU) and TURN servers for users behind strict networks. A self-hosted open-source SFU or a managed service is far cheaper than building one. The choice is a phase 4 decision (see open questions). The shared table needs live updates (WebSocket) between server and browsers, which 4dom does not have today.

## Phasing and dependencies

The features ship in four phases, each one usable on its own. Replay (F3) is the base for video, robot coaching and live teaching, so it comes early.

```mermaid
flowchart LR
  subgraph P1["Phase 1 · Foundations"]
    F1["F1 Multi-language UI<br/>Spanish first"]
    F2["F2 Tile visibility<br/>per player"]
  end
  subgraph P2["Phase 2 · Replay and video"]
    F3["F3 Replay controls<br/>speed, thinking"]
    F4["F4 Video export<br/>commentator PIP"]
    F8["F8 Sharing, publishing<br/>and profiles"]
  end
  subgraph P3["Phase 3 · Robots"]
    F5["F5 Play vs robots<br/>rule-based"]
    F6["F6 Teachable robots<br/>lessons from coach"]
  end
  subgraph P4["Phase 4 · Teaching"]
    F7["F7 Teaching platform<br/>classes, exercises,<br/>live sessions, audio and video"]
  end
  F2 --> F3
  F3 --> F4
  F4 --> F8
  F3 --> F6
  F5 --> F6
  F3 --> F7
  F5 --> F7
  F6 --> F7
```

Arrows point from a feature to the ones that build on it.

## Cross-cutting requirements

| Area | Requirement |
| --- | --- |
| Rules engine | Robots, replay and exercises all go through `engine.replay`; game state is still never stored. |
| Hidden information | Any view that hides hands (F2, F5, F7) gets hidden tiles from the server only when they may be seen, not hidden by the page. |
| Privacy | Camera, microphone and recordings need explicit consent, a visible recording indicator, and a way for a user to delete their recordings. |
| Storage | Videos, session recordings and profile photos need file storage outside Postgres, with a per-user limit. |
| Access | Who sees what (owner, shares, published, admins, later paid channels) is decided by one policy on the server (F8.20), for items, lists and files alike. |
| Live updates | F5.7 and F7 need WebSocket connections; the Vite dev server is not enough for production, so a production build behind the reverse proxy is required by phase 4. |
| Cost | A language model (F6) and a media server (F7) are the first running costs beyond hosting. |
| Docs and tests | Each feature updates the user guide in English and Spanish, and adds engine, API and geometry tests as in `AGENTS.md`. |

## Open questions

- [ ] Which scoring and match rules apply (target 100 or 200 points, how blocked hands are counted)? Needed for F3.9 and F5.6.
- [x] Can hands be hidden while a hand is being recorded on the Play tab, or only on the Display tab? (F2) — Only on the Display tab: Setup and Play always show every hand (see [F2 design](design/F2-tile-visibility.md#decisions)).
- [x] Video: record in the browser and convert, or render on the server? (F4) — Encode MP4 in the browser (WebCodecs), with no conversion; the server stores the file (see [F4 design](design/F4-video-export.md#decisions)).
- [x] Are videos and session recordings kept on the server, and for how long? (F4.13, F7.14) — Videos are kept on the server until deleted, with a 2 GB quota per user and 300 MB per file (see [F4 design](design/F4-video-export.md#decisions)). Session recordings (F7.14) will reuse the same storage.
- [ ] Which language model turns coaching words into lessons, and who pays for its use? (F6.2)
- [ ] Can teachers create student accounts, or do admins keep creating every account? (F7.1)
- [ ] Self-hosted media server or a managed service, and how many people per session? (F7.10, F7.15)
- [x] Sharing and publishing (F8): may editors save videos, may viewers see every hand, may a game be published before the hand ends, is every user listed in the directory, and who sets usernames? — Yes to all; usernames stay admin-set for now (see [F8 design](design/F8-social.md#decisions)).
- [ ] Paid channels (after F8): which payment provider, which currency, and does it need self sign-up?
- [ ] Is a Spanish-speaking domino player available to review the vocabulary and the starter robot rules? (F1.7, F5.10)
