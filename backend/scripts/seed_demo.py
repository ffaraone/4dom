"""Seed demo accounts and three example games through the API.

    uv run python scripts/seed_demo.py        # API_BASE defaults to http://localhost:8000/api
    SEED_LANG=es-ES uv run python scripts/seed_demo.py   # Spanish game titles (screenshots)

Logs in with the bootstrap admin (admin@example.com / admin1234 unless changed in .env).
"""

import os
import random

import httpx

BASE = os.environ.get("API_BASE", "http://localhost:8000/api")
# game titles are user content, so the Spanish screenshots need Spanish ones
TITLES = {
    "en": (
        "Chapter 3 · The opening double",
        "Chapter 5 · Blocking the six",
        "Draft · Example for chapter 7",
    ),
    "es-ES": (
        "Capítulo 3 · El doble de salida",
        "Capítulo 5 · Cerrando el seis",
        "Borrador · Ejemplo para el capítulo 7",
    ),
}[os.environ.get("SEED_LANG", "en")]
c = httpx.Client(base_url=BASE)
# the bootstrap admin from .env (`make seed` runs inside the app container, which has it)
ADMIN_EMAIL = os.environ.get("FOURDOM_ADMIN_EMAIL", "admin@example.com")
ADMIN_PASSWORD = os.environ.get("FOURDOM_ADMIN_PASSWORD", "admin1234")  # nosec B105: dev default
r = c.post("/auth/login", json={"identifier": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
r.raise_for_status()
# a bearer token, not the cookie: with FOURDOM_COOKIE_SECURE=true it is Secure, and httpx
# does not send it back over plain http
c.cookies.clear()
c.headers["Authorization"] = (
    f"Bearer {r.cookies[os.environ.get('FOURDOM_COOKIE_NAME', 'access_token')]}"
)

# more accounts for the backoffice screenshot (idempotent: fixes usernames on re-runs)
for u in [
    {"email": "maria@example.com", "username": "maria", "name": "María Pérez", "role": "admin"},
    {"email": "jose@example.com", "username": "jose", "name": "José Luis", "role": "user"},
]:
    if c.post("/admin/users", json=u).status_code == 409:
        existing = next(x for x in c.get("/admin/users").json() if x["email"] == u["email"])
        c.patch(
            f"/admin/users/{existing['id']}", json={"username": u["username"], "role": u["role"]}
        )

random.seed(7)
tiles = [[a, b] for a in range(7) for b in range(a + 1)]


def deal(seed):
    random.seed(seed)
    d = tiles[:]
    random.shuffle(d)
    return [sorted(d[i * 7 : (i + 1) * 7], reverse=True) for i in range(4)]


def autoplay(gid, n, seed=1):
    random.seed(seed)
    for _ in range(n):
        g = c.get(f"/games/{gid}").json()
        st = g["state"]
        if st["status"] != "playing":
            break
        lm = st["legal_moves"]
        # a move without a choice has no thinking time
        think = "N" if st["forced"] else random.choices("NSML", weights=[5, 3, 2, 1])[0]  # nosec B311
        if not lm:
            c.post(f"/games/{gid}/moves", json={"tile": None, "thinking": think}).raise_for_status()
            continue
        # prefer doubles and high tiles for a lively table
        lm.sort(key=lambda m: (m["tile"][0] == m["tile"][1], sum(m["tile"])), reverse=True)
        m = lm[0] if random.random() < 0.7 else random.choice(lm)  # nosec B311: demo data
        # mostly quick moves, sometimes a long think
        m["thinking"] = think
        c.post(f"/games/{gid}/moves", json=m).raise_for_status()


players = ["Ana", "Bruno", "Carla", "Diego"]
g1 = c.post(
    "/games",
    json={
        "title": TITLES[0],
        "players": players,
        "hands": deal(3),
        "first_seat": 0,
        "layout": {"show_numbers": True},
    },
).json()
# make sure south opens with a double if they hold one
south = g1["hands"][0]
dbl = next((t for t in south if t[0] == t[1]), None)
c.post(f"/games/{g1['id']}/moves", json={"tile": dbl or south[0]})
autoplay(g1["id"], 13, seed=3)

g2 = c.post(
    "/games",
    json={
        "title": TITLES[1],
        "players": ["Lucía", "Mateo", "Sofía", "Tomás"],
        "hands": deal(11),
        "first_seat": 1,
        "layout": {"show_numbers": True, "theme": "paper", "table": {"w": 22, "h": 13}},
    },
).json()
autoplay(g2["id"], 40, seed=11)

g3 = c.post("/games", json={"title": TITLES[2], "players": players}).json()
print(g1["id"], g2["id"], g3["id"])
for gid in (g1["id"], g2["id"]):
    st = c.get(f"/games/{gid}").json()["state"]
    print(gid, st["status"], len(st["placed"]), "placed", st["result"])
