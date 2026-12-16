"""Load sample data for development and demos (F8.31), through the API.

    uv run python scripts/seed_sample.py                  # API_BASE: http://localhost:8000/api
    uv run python scripts/seed_sample.py --lang es-ES     # Spanish titles, descriptions, bios
    uv run python scripts/seed_sample.py --reset          # delete the sample accounts first
    make sample                                           # the same, in the app container

It creates twelve users (``@sample.example``, password ``sample-pass``) with profiles,
pictures, cities and countries; about 25 games dealt at random and played by a simple robot,
with Markdown descriptions, shares (editors are co-authors); published games and videos (a
short clip from ``scripts/sample/clip.mp4``); and star ratings from the other users.

Everything goes through the API, so every move is checked by the engine. Logs in with the
bootstrap admin (``FOURDOM_ADMIN_EMAIL`` / ``FOURDOM_ADMIN_PASSWORD``). Runs only against a
local server unless ``--allow-remote`` is given. Run it again after ``--reset``; without it,
a second run stops when the sample users are there.

Every name, place, picture and game here is made up.
"""

import argparse
import io
import os
import random
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

import httpx
from PIL import Image, ImageDraw, ImageFont

DOMAIN = "sample.example"
PASSWORD = "sample-pass"  # nosec B105: made-up accounts for local data
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "app", "api"}
CLIP = Path(__file__).resolve().parent / "sample" / "clip.mp4"

# made-up people: username, name, city, country, bio (en, es), how often they publish (0..1)
PEOPLE = [
    (
        "carmen",
        "Carmen Rivera",
        "San Juan",
        "PR",
        (
            "Domino teacher for twenty years. I like hands that end in a capicúa.",
            "Profesora de dominó desde hace veinte años. Me gustan las manos que acaban en "
            "capicúa.",
        ),
        0.9,
    ),
    (
        "javier",
        "Javier Ortega",
        "Madrid",
        "ES",
        (
            "Club player. I write down every hand I lose, to learn from it.",
            "Jugador de club. Apunto cada mano que pierdo para aprender de ella.",
        ),
        0.8,
    ),
    (
        "yolanda",
        "Yolanda Pérez",
        "La Habana",
        "CU",
        ("I count tiles. Always.", "Cuento fichas. Siempre."),
        0.8,
    ),
    (
        "miguelangel",
        "Miguel Ángel Ruiz",
        "Santo Domingo",
        "DO",
        (
            "Tournament player and coach of a youth team.",
            "Jugador de torneos y entrenador de un equipo juvenil.",
        ),
        0.7,
    ),
    (
        "daniela",
        "Daniela Castro",
        "Caracas",
        "VE",
        ("Learning the pairs game with my father.", "Aprendiendo a jugar en pareja con mi padre."),
        0.3,
    ),
    (
        "luisf",
        "Luis Fernández",
        "Miami",
        "US",
        (
            "Sunday games in the park, and video lessons the rest of the week.",
            "Partidas del domingo en el parque y lecciones en vídeo el resto de la semana.",
        ),
        0.6,
    ),
    (
        "rosad",
        "Rosa Delgado",
        "Ciudad de México",
        "MX",
        ("I am here to watch and learn.", "Estoy aquí para mirar y aprender."),
        0.1,
    ),
    (
        "andres",
        "Andrés Molina",
        "Barranquilla",
        "CO",
        ("Partner of Daniela in the club league.", "Pareja de Daniela en la liga del club."),
        0.2,
    ),
    ("bea", "Beatriz Romero", "Sevilla", "ES", None, 0.2),
    (
        "ernesto",
        "Ernesto Valdés",
        None,
        "CU",
        ("Old school: the six-double opens.", "De la vieja escuela: sale el doble seis."),
        0.4,
    ),
    (
        "patri",
        "Patricia Gómez",
        "Panamá",
        "PA",
        ("Blocked games are my favourite.", "Los tranques son mis favoritos."),
        0.3,
    ),
    ("hector", "Héctor Santos", "Ponce", "PR", None, 0.1),
]

# lesson themes: (English title, Spanish title, what to look at in English and Spanish)
THEMES = [
    (
        "Opening with a double",
        "La salida de dobles",
        "who opens and why the double goes first",
        "quién sale y por qué sale el doble",
    ),
    (
        "Blocking the six",
        "Cerrando el seis",
        "how the sixes run out and who is left without them",
        "cómo se acaban los seises y quién se queda sin ellos",
    ),
    (
        "Counting tiles",
        "Contar fichas",
        "how many tiles of each number are still out",
        "cuántas fichas de cada número quedan fuera",
    ),
    (
        "Playing for your partner",
        "Jugar para la pareja",
        "when to leave an end open for your partner",
        "cuándo dejar una punta abierta para la pareja",
    ),
    (
        "When the pass comes",
        "Cuando llega el pase",
        "what a pass tells you about a hand",
        "qué dice un pase de una mano",
    ),
    (
        "The blocked game",
        "El tranque",
        "who closes the game and who wins the count",
        "quién tranca y quién gana el conteo",
    ),
    (
        "Defending a strong number",
        "Defender la data",
        "keeping the number you hold the most of",
        "guardar el número del que más fichas tienes",
    ),
    (
        "Reading the opponents",
        "Leer a los rivales",
        "what the opponents' passes and plays give away",
        "lo que delatan los pases y las jugadas rivales",
    ),
    (
        "A capicúa finish",
        "Un final en capicúa",
        "the last tile, which fits both ends",
        "la última ficha, que entra por las dos puntas",
    ),
]

TEXT = {
    "en": {
        "lesson": "Lesson {n} · {theme}",
        "practice": "Practice · {theme}",
        "intro": "A hand to study **{theme}**.",
        "look": "## What to look at",
        "points": [
            "{point}.",
            "The thinking time of each player: where they hesitated.",
            "The tiles left in each hand at the end.",
        ],
        "quote": "> Replay it slowly, and pause before every move to guess the next tile.",
        "players": "Played by {players}.",
        "export": "{theme} — replay",
        "commentary": "{theme} — commented",
    },
    "es-ES": {
        "lesson": "Lección {n} · {theme}",
        "practice": "Práctica · {theme}",
        "intro": "Una mano para estudiar **{theme}**.",
        "look": "## En qué fijarse",
        "points": [
            "{point}.",
            "El tiempo de pensar de cada jugador: dónde dudó.",
            "Las fichas que quedan en cada mano al final.",
        ],
        "quote": "> Míralo despacio y para antes de cada jugada para adivinar la siguiente ficha.",
        "players": "Jugada por {players}.",
        "export": "{theme} — repetición",
        "commentary": "{theme} — comentada",
    },
}

TABLE_NAMES = [
    "Ana",
    "Bruno",
    "Carla",
    "Diego",
    "Elena",
    "Fermín",
    "Gloria",
    "Iván",
    "Julia",
    "Leo",
    "Marta",
    "Nico",
    "Olga",
    "Pepe",
    "Quique",
    "Sara",
    "Tere",
    "Vicente",
]

COLOURS = ["#2e6b3f", "#2b4c7e", "#9b2e2e", "#7a4b9b", "#b5651d", "#1f7a7a", "#5d6d1e", "#8a3b62"]
ALL_TILES = [[a, b] for a in range(7) for b in range(a + 1)]


@dataclass
class Person:
    username: str
    name: str
    email: str
    client: httpx.Client
    id: str
    publishes: float


def fail(message: str) -> None:
    print(message, file=sys.stderr)
    sys.exit(1)


def check(r: httpx.Response) -> dict:
    if r.is_error:
        fail(f"{r.request.method} {r.request.url.path}: {r.status_code} {r.text}")
    return r.json() if r.content else {}


def login(base: str, email: str, password: str) -> httpx.Client:
    """A client logged in with a bearer token: with ``FOURDOM_COOKIE_SECURE=true`` the session
    cookie is ``Secure``, and httpx does not send it back over plain http."""
    c = httpx.Client(base_url=base, timeout=60)
    r = c.post("/auth/login", json={"identifier": email, "password": password})
    check(r)
    token = r.cookies.get(os.environ.get("FOURDOM_COOKIE_NAME", "access_token"))
    if not token:
        fail("the login answered without a session cookie")
    c.cookies.clear()
    c.headers["Authorization"] = f"Bearer {token}"
    return c


# --- pictures: made up, no faces -------------------------------------------------------------


# Pillow's own font has no "ú" or "—": use DejaVu (in the app image) when it is there.
FONT_FILES = ("DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")


def _font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for name in FONT_FILES:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def _tile(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, pips: tuple[int, int]) -> None:
    """A domino tile standing up, ``w`` wide, with its pips."""
    h = w * 2
    draw.rounded_rectangle((x, y, x + w, y + h), radius=w // 8, fill="#f4ecd8", outline="#1d1d1d")
    draw.line((x + w // 8, y + w, x + w - w // 8, y + w), fill="#1d1d1d", width=max(2, w // 40))
    spots = {
        1: [(0.5, 0.5)],
        2: [(0.25, 0.25), (0.75, 0.75)],
        3: [(0.25, 0.25), (0.5, 0.5), (0.75, 0.75)],
        4: [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)],
        5: [(0.25, 0.25), (0.75, 0.25), (0.5, 0.5), (0.25, 0.75), (0.75, 0.75)],
        6: [(0.25, 0.2), (0.75, 0.2), (0.25, 0.5), (0.75, 0.5), (0.25, 0.8), (0.75, 0.8)],
    }
    r = w // 12
    for half, n in enumerate(pips):
        for sx, sy in spots.get(n, []):
            cx, cy = x + sx * w, y + half * w + sy * w
            draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill="#1d1d1d")


def _png(img: Image.Image, fmt: str = "PNG") -> bytes:
    out = io.BytesIO()
    img.save(out, fmt)
    return out.getvalue()


def avatar(rng: random.Random) -> bytes:
    """A coloured square with a domino tile, slightly turned."""
    img = Image.new("RGB", (512, 512), rng.choice(COLOURS))
    tile = Image.new("RGBA", (220, 420), (0, 0, 0, 0))
    _tile(ImageDraw.Draw(tile), 10, 0, 200, (rng.randint(0, 6), rng.randint(0, 6)))
    tile = tile.rotate(rng.uniform(-25, 25), expand=True, resample=Image.Resampling.BICUBIC)
    img.paste(tile, ((512 - tile.width) // 2, (512 - tile.height) // 2), tile)
    return _png(img)


def poster(title: str, rng: random.Random) -> bytes:
    """The felt, two tiles and the title: a video's picture."""
    img = Image.new("RGB", (960, 540), "#2e6b3f")
    draw = ImageDraw.Draw(img)
    for i in range(2):
        _tile(draw, 620 + i * 140, 120, 110, (rng.randint(0, 6), rng.randint(0, 6)))
    font, lines = _font(48), [""]
    for word in title.split():  # wrap before the tiles
        line = f"{lines[-1]} {word}".strip()
        if lines[-1] and draw.textlength(line, font=font) > 520:
            lines.append(word)
        else:
            lines[-1] = line
    for i, line in enumerate(lines[:4]):
        draw.text((60, 150 + i * 62), line, font=font, fill="#f4ecd8")
    return _png(img, "JPEG")


# --- games ---------------------------------------------------------------------------------


def deal(rng: random.Random) -> list[list[list[int]]]:
    tiles = ALL_TILES[:]
    rng.shuffle(tiles)
    return [sorted(tiles[i * 7 : (i + 1) * 7], reverse=True) for i in range(4)]


def play(c: httpx.Client, game: dict, rng: random.Random, stop_after: int | None = None) -> dict:
    """A simple robot: mostly the heaviest tile, doubles first; random thinking times."""
    played = 0
    while game["state"]["status"] == "playing" and (stop_after is None or played < stop_after):
        state = game["state"]
        # a move without a choice has no thinking time
        think = "N" if state["forced"] else rng.choices("NSML", weights=[5, 3, 2, 1])[0]
        moves = state["legal_moves"]
        if not moves:
            move = {"tile": None, "thinking": think}
        else:
            moves.sort(key=lambda m: (m["tile"][0] == m["tile"][1], sum(m["tile"])), reverse=True)
            move = moves[0] if rng.random() < 0.7 else rng.choice(moves)
            move = {**move, "thinking": think}
        game = check(c.post(f"/games/{game['id']}/moves", json=move))
        played += 1
    return game


def description(lang: str, theme: tuple[str, ...], players: list[str]) -> str:
    text = TEXT[lang]
    name, point = (theme[0], theme[2]) if lang == "en" else (theme[1], theme[3])
    points = [p.format(point=point[0].upper() + point[1:]) for p in text["points"]]
    return "\n\n".join(
        [
            text["intro"].format(theme=name.lower()),
            text["look"],
            "\n".join(f"{i}. {p}" for i, p in enumerate(points, 1)),
            text["quote"],
            text["players"].format(players=", ".join(players)),
        ]
    )


# --- the run -------------------------------------------------------------------------------


def reset(admin: httpx.Client) -> int:
    users = check(admin.get("/admin/users"))
    sample = [u for u in users if u["email"].endswith(f"@{DOMAIN}")]
    for u in sample:
        check(admin.delete(f"/admin/users/{u['id']}"))
    return len(sample)


def create_people(base: str, admin: httpx.Client, lang: str, rng: random.Random) -> list[Person]:
    people = []
    for username, name, city, country, bios, publishes in PEOPLE:
        email = f"{username}@{DOMAIN}"
        body = {"email": email, "username": username, "name": name, "password": PASSWORD}
        r = admin.post("/admin/users", json={**body, "language": lang})
        if r.status_code == 409:
            fail(
                f"{r.json()['detail']['message']} ({username}): sample data is already loaded, "
                "or someone has that username. Run with --reset to load it again."
            )
        user = check(r)
        c = login(base, email, PASSWORD)
        bio = None if bios is None else bios[0 if lang == "en" else 1]
        check(c.patch("/auth/me", json={"bio": bio, "city": city, "country": country}))
        if rng.random() < 0.75:  # some keep their initials
            files = {"file": ("photo.png", avatar(rng), "image/png")}
            check(c.put("/auth/me/avatar", files=files))
        people.append(Person(username, name, email, c, user["id"], publishes))
    return people


def create_games(people: list[Person], lang: str, rng: random.Random, count: int) -> list[dict]:
    """Games by the people who publish most, played to the end (a few left half-way)."""
    text = TEXT[lang]
    owners = [p for p in people if p.publishes >= 0.3]
    lesson = {p.username: 0 for p in owners}
    games = []
    for i in range(count):
        owner = rng.choices(owners, weights=[p.publishes for p in owners])[0]
        theme = rng.choice(THEMES)
        name = theme[0] if lang == "en" else theme[1]
        lesson[owner.username] += 1
        title = (
            text["lesson"].format(n=lesson[owner.username], theme=name)
            if rng.random() < 0.7
            else text["practice"].format(theme=name)
        )
        players = rng.sample(TABLE_NAMES, 4)
        body = {
            "title": title,
            "players": players,
            "hands": deal(rng),
            "first_seat": rng.randrange(4),
            "layout": {"show_numbers": rng.random() < 0.5},
        }
        if rng.random() < 0.85:
            body["description"] = description(lang, theme, players)
        game = check(owner.client.post("/games", json=body))
        unfinished = i % 9 == 4  # a few hands still being recorded
        game = play(owner.client, game, rng, stop_after=rng.randint(3, 8) if unfinished else None)
        game["_owner"] = owner
        game["_theme"] = theme
        games.append(game)
    return games


def share_games(people: list[Person], games: list[dict], rng: random.Random) -> None:
    for game in games:
        owner = game["_owner"]
        others = [p for p in people if p is not owner]
        for person in rng.sample(others, rng.choice([0, 0, 1, 1, 2, 3])):
            # an editor is a co-author of the game and of its videos
            body = {"permission": "edit" if rng.random() < 0.5 else "view"}
            check(owner.client.put(f"/games/{game['id']}/shares/{person.id}", json=body))


def publish(games: list[dict], rng: random.Random) -> list[dict]:
    public = []
    for game in games:
        owner = game["_owner"]
        # about two thirds, more from the people who publish most
        if rng.random() < 0.35 + 0.5 * owner.publishes:
            check(owner.client.patch(f"/games/{game['id']}", json={"audience": "public"}))
            public.append(game)
    return public


def save_videos(
    games: list[dict], admin: httpx.Client, lang: str, rng: random.Random
) -> list[tuple[dict, Person]]:
    """A video on most finished games, most of them published: the game's owner asks, an
    admin accepts (one request is left waiting, to have something to review)."""
    clip = CLIP.read_bytes()
    text = TEXT[lang]
    videos = []
    for game in games:
        if game["state"]["status"] != "finished" or rng.random() < 0.3:
            continue
        owner = game["_owner"]
        theme = game["_theme"][0] if lang == "en" else game["_theme"][1]
        kind = rng.choice(["export", "commentary"])
        title = text[kind].format(theme=theme)
        params = {
            "kind": kind,
            "title": title,
            "range_from": 0,
            "range_to": len(game["moves"]),
            "language": lang,
            "has_camera": kind == "commentary" and rng.random() < 0.5,
        }
        video = check(
            owner.client.post(
                f"/games/{game['id']}/videos",
                params=params,
                content=clip,
                headers={"content-type": "video/mp4"},
            )
        )
        check(
            owner.client.put(
                f"/videos/{video['id']}/poster",
                content=poster(title, rng),
                headers={"content-type": "image/jpeg"},
            )
        )
        if rng.random() < 0.85:
            check(owner.client.post(f"/videos/{video['id']}/publication"))
            if videos:  # the first one waits for a review
                decision = {"accept": True}
                check(admin.post(f"/admin/reviews/{video['id']}", json=decision))
            videos.append((video, owner))
    videos = videos[1:]
    return videos


def rate(
    people: list[Person],
    items: list[tuple[str, str, set[str]]],
    rng: random.Random,
) -> int:
    """Each item gets a quality; people who are not its authors rate around it."""
    given = 0
    for kind, item_id, authors in items:
        quality = rng.uniform(2.3, 4.9)
        raters = [p for p in people if p.id not in authors]
        for person in rng.sample(raters, rng.randint(0, min(9, len(raters)))):
            stars = max(1, min(5, round(rng.gauss(quality, 0.8))))
            check(person.client.put(f"/{kind}/{item_id}/rating", json={"stars": stars}))
            given += 1
    return given


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--lang", choices=["en", "es-ES"], default="en")
    parser.add_argument("--seed", type=int, default=2026, help="the same seed, the same data")
    parser.add_argument("--games", type=int, default=25)
    parser.add_argument("--reset", action="store_true", help="delete the sample accounts first")
    parser.add_argument("--allow-remote", action="store_true", help="run against a remote API")
    args = parser.parse_args()

    base = os.environ.get("API_BASE", "http://localhost:8000/api")
    host = urlparse(base).hostname or ""
    if host not in LOCAL_HOSTS and not args.allow_remote:
        fail(f"{base} is not a local server: pass --allow-remote to load sample data there")
    if not CLIP.exists():
        fail(f"missing {CLIP}")

    rng = random.Random(args.seed)  # nosec B311: made-up data, not security
    admin = login(
        base,
        os.environ.get("FOURDOM_ADMIN_EMAIL", "admin@example.com"),
        os.environ.get("FOURDOM_ADMIN_PASSWORD", "admin1234"),  # nosec B105: dev default
    )
    if args.reset:
        print(f"deleted {reset(admin)} sample accounts")

    people = create_people(base, admin, args.lang, rng)
    print(f"{len(people)} users (@{DOMAIN}, password {PASSWORD})")
    games = create_games(people, args.lang, rng, args.games)
    finished = sum(g["state"]["status"] == "finished" for g in games)
    print(f"{len(games)} games ({finished} finished)")
    share_games(people, games, rng)
    public = publish(games, rng)
    print(f"{len(public)} games published")
    videos = save_videos(public, admin, args.lang, rng)
    print(f"{len(videos)} videos published")

    # read the authors back (the owner and the editors chosen when sharing); a video's
    # authors are its game's
    items = []
    authors: dict[str, set[str]] = {}
    for game in public:
        out = check(game["_owner"].client.get(f"/games/{game['id']}"))
        authors[game["id"]] = {a["id"] for a in out["authors"]}
        items.append(("games", game["id"], authors[game["id"]]))
    items += [("videos", v["id"], authors[v["game_id"]]) for v, _ in videos]
    print(f"{rate(people, items, rng)} ratings")


if __name__ == "__main__":
    main()
