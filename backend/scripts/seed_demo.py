"""Seed demo accounts and three example games through the API.

    uv run python scripts/seed_demo.py        # API_BASE defaults to http://localhost:8000/api

Logs in with the bootstrap admin (admin@example.com / admin1234 unless changed in .env).
"""

import os
import random

import httpx

BASE = os.environ.get("API_BASE", "http://localhost:8000/api")
c = httpx.Client(base_url=BASE)
r = c.post("/auth/login", json={"email": "admin@example.com", "password": "admin1234"})
r.raise_for_status()

# a second account for the backoffice screenshot
for u in [
    {"email": "maria@example.com", "name": "María Pérez"},
    {"email": "jose@example.com", "name": "José Luis", "role": "user"},
]:
    c.post("/admin/users", json=u)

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
        if not lm:
            c.post(f"/games/{gid}/moves", json={"tile": None}).raise_for_status()
            continue
        # prefer doubles and high tiles for a lively table
        lm.sort(key=lambda m: (m["tile"][0] == m["tile"][1], sum(m["tile"])), reverse=True)
        m = lm[0] if random.random() < 0.7 else random.choice(lm)
        c.post(f"/games/{gid}/moves", json=m).raise_for_status()


players = ["Ana", "Bruno", "Carla", "Diego"]
g1 = c.post(
    "/games",
    json={
        "title": "Chapter 3 · The opening double",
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
        "title": "Chapter 5 · Blocking the six",
        "players": ["Lucía", "Mateo", "Sofía", "Tomás"],
        "hands": deal(11),
        "first_seat": 1,
        "layout": {"show_numbers": True, "theme": "paper", "table": {"w": 22, "h": 13}},
    },
).json()
autoplay(g2["id"], 40, seed=11)

g3 = c.post("/games", json={"title": "Draft · Example for chapter 7", "players": players}).json()
print(g1["id"], g2["id"], g3["id"])
for gid in (g1["id"], g2["id"]):
    st = c.get(f"/games/{gid}").json()["state"]
    print(gid, st["status"], len(st["placed"]), "placed", st["result"])
