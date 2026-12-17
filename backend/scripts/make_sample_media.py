"""Make the sample data's media: profile photos and commented videos (dev only).

    make sample-media                     # in the Playwright image, next to the dev stack

- **Profile photos**: a DiceBear "Personas" avatar for every sample user (``AVATARS``), written
  to ``scripts/sample/avatars/<username>.png`` (committed).
- **Commented videos**: the hands of ``scripts/sample/commented.json``, replayed by the app's
  own video compositor (``frontend/scripts/sample-videos/``, served by the dev stack's Vite),
  paused for every comment, with the commentator in the camera picture: their avatar, which
  moves its mouth with the voice and blinks. The voice is Kokoro (text to speech, Apache-2.0)
  in English and Spanish. ffmpeg encodes each video (H.264 + AAC) to
  ``scripts/sample/videos/<key>-<lang>.mp4``, with its poster (``.jpg``); those are not
  committed. ``seed_sample.py`` uploads them when they are there.

Needs the dev stack's frontend (``make start``) and, the first time, the network: the Python
packages, and Kokoro's model and voices (about 120 MB, kept in ``scripts/sample/.cache/``).
A video is made again only when its game, comments or voice change (``--force`` for all).

Personas avatars are by Draftbit (https://personas.draftbit.com/), CC BY 4.0, through
DiceBear (MIT).
"""

import argparse
import base64
import hashlib
import json
import subprocess  # nosec B404: runs the ffmpeg of imageio-ffmpeg
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import soundfile as sf
from imageio_ffmpeg import get_ffmpeg_exe
from playwright.sync_api import Page, sync_playwright

HERE = Path(__file__).resolve().parent
SAMPLE = HERE / "sample"
CACHE = SAMPLE / ".cache"
VIDEOS = SAMPLE / "videos"
AVATAR_DIR = SAMPLE / "avatars"
sys.path.insert(0, str(HERE.parent))

from app.domino.engine import Move, Rules, replay, state_to_dict  # noqa: E402

PAGE = "http://localhost:5173/scripts/sample-videos/index.html"
KOKORO = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
MODEL, VOICES = "kokoro-v1.0.int8.onnx", "voices-v1.0.bin"
LANGS = {"en": ("en", "en-us"), "es-ES": ("es", "es")}  # commentary key, Kokoro language
SPEED = 1.5  # the replay between comments

# DiceBear Personas options per sample user: the face is fixed (eyes open, a smile), so the
# commentators' mouths and eyes can move from there
_FACE = {"eyes": ["open"], "mouth": ["smile"], "nose": ["smallRound"]}
AVATARS: dict[str, dict] = {
    "carmen": {"hair": ["bobCut"], "hairColor": ["6c4545"], "skinColor": ["d78774"]},
    "javier": {
        "hair": ["shortCombover"],
        "hairColor": ["362c47"],
        "skinColor": ["e5a07e"],
        "facialHair": ["beardMustache"],
        "facialHairProbability": 100,
    },
    "yolanda": {"hair": ["curlyBun"], "hairColor": ["362c47"], "skinColor": ["92594b"]},
    "miguelangel": {
        "hair": ["fade"],
        "hairColor": ["362c47"],
        "skinColor": ["b16a5b"],
        "facialHair": ["goatee"],
        "facialHairProbability": 100,
    },
    "daniela": {
        "hair": ["pigtails"],
        "hairColor": ["f29c65"],
        "skinColor": ["eeb4a4"],
        "eyes": ["happy"],
        "mouth": ["bigSmile"],
    },
    "luisf": {
        "hair": ["buzzcut"],
        "hairColor": ["6c4545"],
        "skinColor": ["d78774"],
        "eyes": ["glasses"],
    },
    "rosad": {
        "hair": ["long"],
        "hairColor": ["e15c66"],
        "skinColor": ["e7a391"],
        "mouth": ["lips"],
    },
    "andres": {
        "hair": ["curlyHighTop"],
        "hairColor": ["362c47"],
        "skinColor": ["623d36"],
        "mouth": ["bigSmile"],
    },
    "bea": {
        "hair": ["bobBangs"],
        "hairColor": ["f27d65"],
        "skinColor": ["eeb4a4"],
        "eyes": ["glasses"],
    },
    "ernesto": {
        "hair": ["balding"],
        "hairColor": ["dee1f5"],
        "skinColor": ["e5a07e"],
        "facialHair": ["walrus"],
        "facialHairProbability": 100,
    },
    "patri": {
        "hair": ["extraLong"],
        "hairColor": ["6c4545"],
        "skinColor": ["b16a5b"],
        "eyes": ["happy"],
    },
    "hector": {
        "hair": ["cap"],
        "hairColor": ["362c47"],
        "skinColor": ["d78774"],
        "facialHair": ["shadow"],
        "facialHairProbability": 100,
    },
}
BACKGROUNDS = ["ffd5dc", "b6e3f4", "c0aede", "c1f4c5", "ffdfbf", "d1d4f9"]
NAMES = {
    "carmen": "Carmen Rivera",
    "yolanda": "Yolanda Pérez",
    "miguelangel": "Miguel Ángel Ruiz",
    "javier": "Javier Ortega",
}


def avatar_options(username: str) -> dict:
    i = list(AVATARS).index(username)
    return {
        "facialHairProbability": 0,
        **_FACE,
        **AVATARS[username],
        "backgroundColor": [BACKGROUNDS[i % len(BACKGROUNDS)]],
    }


def download(name: str) -> Path:
    path = CACHE / name
    if not path.exists():
        print(f"downloading {name}")
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        urllib.request.urlretrieve(KOKORO + name, tmp)  # nosec B310: a fixed https URL
        tmp.rename(path)
    return path


class Voice:
    """Kokoro, loaded once; every clip is kept in the cache by its text and voice."""

    def __init__(self) -> None:
        from kokoro_onnx import Kokoro

        self.kokoro = Kokoro(str(download(MODEL)), str(download(VOICES)))

    def say(self, text: str, voice: str, lang: str) -> tuple[np.ndarray, int]:
        key = hashlib.sha256(f"{voice}|{lang}|{text}".encode()).hexdigest()[:16]
        path = CACHE / "speech" / f"{key}.wav"
        if not path.exists():
            samples, rate = self.kokoro.create(text, voice=voice, speed=1.0, lang=lang)
            path.parent.mkdir(parents=True, exist_ok=True)
            sf.write(path, samples, rate)
        samples, rate = sf.read(path, dtype="float32")
        return samples, rate


def game_of(spec: dict, lang: str) -> dict:
    """The game as the API would send it (what the compositor reads)."""
    hands = [[tuple(t) for t in h] for h in spec["hands"]]
    moves = [Move.from_dict(m) for m in spec["moves"]]
    state = replay(hands, spec["first_seat"], moves)
    now = datetime.now(UTC).isoformat()
    return {
        "id": spec["key"],
        "title": spec["title"][0 if lang == "en" else 1],
        "players": spec["players"],
        "hands": spec["hands"],
        "first_seat": spec["first_seat"],
        "rules": {},
        "moves": [m.to_dict() for m in moves],
        "layout": {},
        "created_at": now,
        "updated_at": now,
        "state": state_to_dict(state, Rules()),
    }


def mouth_levels(track: np.ndarray, rate: int, frames: int, fps: int = 30) -> list[int]:
    """How open the mouth is in each frame (0 closed, 1, 2), from the voice's loudness."""
    step = rate / fps
    rms = np.array(
        [
            float(np.sqrt(np.mean(track[int(k * step) : int((k + 1) * step)] ** 2) or 0))
            for k in range(frames)
        ]
    )
    peak = float(np.percentile(rms[rms > 0], 95)) if (rms > 0).any() else 1.0
    r = rms / peak
    levels = np.where(r < 0.12, 0, np.where(r < 0.45, 1, 2))
    # a mouth never stays open for a single frame between closed ones
    for k in range(1, frames - 1):
        if levels[k - 1] == 0 and levels[k + 1] == 0:
            levels[k] = 0
    return [int(v) for v in levels]


def make_video(page: Page, voice: Voice, spec: dict, lang: str, out: Path) -> None:
    key, kokoro_lang = LANGS[lang]
    owner = spec["owner"]
    clips = [voice.say(c[key], spec["voices"][key], kokoro_lang) for c in spec["commentary"]]
    rate = clips[0][1]
    job = {
        "game": game_of(spec, lang),
        "lang": lang,
        "clips": [
            {"at": c["at"], "seconds": len(s) / r}
            for c, (s, r) in zip(spec["commentary"], clips, strict=True)
        ],
        "commentator": {"name": NAMES[owner], "seed": owner, "options": avatar_options(owner)},
        "cover_background": spec["cover"],
        "speed": SPEED,
    }
    info = page.evaluate("job => window.__load(job)", job)
    frames, starts = info["frames"], info["starts"]
    # the clips in order of their place in the game (as the page cut the replay)
    order = sorted(range(len(clips)), key=lambda i: spec["commentary"][i]["at"])
    track = np.zeros(int(info["seconds"] * rate) + rate, dtype=np.float32)
    for start, i in zip(starts, order, strict=True):
        samples = clips[i][0]
        a = int(start * rate)
        track[a : a + len(samples)] += samples[: len(track) - a]
    track = track[: int(frames / 30 * rate)]
    page.evaluate("levels => window.__mouth(levels)", mouth_levels(track, rate, frames))

    wav = CACHE / f"{out.stem}.wav"
    sf.write(wav, track, rate)
    tmp = out.with_suffix(".part.mp4")
    ffmpeg = subprocess.Popen(  # nosec B603: fixed arguments
        [
            get_ffmpeg_exe(),
            "-y",
            "-loglevel",
            "error",
            "-f",
            "image2pipe",
            "-framerate",
            "30",
            "-c:v",
            "mjpeg",
            "-i",
            "-",
            "-i",
            str(wav),
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-tune",
            "animation",
            "-crf",
            "26",
            "-g",
            "60",
            # the JPEGs are full range: the video is the usual limited range
            "-vf",
            "scale=out_range=tv,format=yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "96k",
            "-ar",
            "48000",
            "-movflags",
            "+faststart",
            str(tmp),
        ],
        stdin=subprocess.PIPE,
    )
    if ffmpeg.stdin is None:
        raise SystemExit("ffmpeg has no input")
    batch = 30
    for k in range(0, frames, batch):
        count = min(batch, frames - k)
        for i, data in enumerate(page.evaluate("a => window.__frames(a[0], a[1])", [k, count])):
            jpeg = base64.b64decode(data)
            ffmpeg.stdin.write(jpeg)
            if k + i == 45:  # the cover, at 1.5 s: the poster
                out.with_suffix(".jpg").write_bytes(jpeg)
        if k % (batch * 20) == 0:
            print(f"  {out.name}: {k}/{frames} frames", flush=True)
    ffmpeg.stdin.close()
    if ffmpeg.wait() != 0:
        raise SystemExit(f"ffmpeg failed on {out.name}")
    tmp.rename(out)
    wav.unlink()
    print(f"  {out.name}: {frames / 30:.0f} s, {out.stat().st_size / 1e6:.1f} MB", flush=True)


def fingerprint(spec: dict, lang: str) -> str:
    """What a video is made from: made again when it changes (``--force`` after changing the
    page, ``frontend/scripts/sample-videos/``)."""
    data = json.dumps([spec, lang, SPEED, avatar_options(spec["owner"])], sort_keys=True)
    return hashlib.sha256(data.encode()).hexdigest()


def open_page(p) -> Page:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto(PAGE)
    page.wait_for_function("window.__ready === true", timeout=120_000)
    return page


def make_one(task: tuple[dict, str, Path]) -> None:
    """One video, in its own browser (a worker process)."""
    spec, lang, out = task
    with sync_playwright() as p:
        page = open_page(p)
        make_video(page, Voice(), spec, lang, out)
        out.with_suffix(".sha256").write_text(fingerprint(spec, lang))
        page.context.browser.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--force", action="store_true", help="make every video again")
    parser.add_argument("--only", help="one video: <key> or <key>-<lang>")
    parser.add_argument("--no-videos", action="store_true", help="profile photos only")
    parser.add_argument("--jobs", type=int, default=3, help="videos made at once")
    args = parser.parse_args()

    games = json.loads((SAMPLE / "commented.json").read_text())["games"]
    with sync_playwright() as p:
        page = open_page(p)
        AVATAR_DIR.mkdir(exist_ok=True)
        for username in AVATARS:
            data = page.evaluate(
                "a => window.__avatar(a[0], a[1], 512)", [username, avatar_options(username)]
            )
            (AVATAR_DIR / f"{username}.png").write_bytes(base64.b64decode(data))
        page.context.browser.close()
    print(f"{len(AVATARS)} profile photos in {AVATAR_DIR}")
    if args.no_videos:
        return

    tasks = []
    VIDEOS.mkdir(exist_ok=True)
    for spec in games:
        for lang in LANGS:
            name = f"{spec['key']}-{lang}"
            if args.only and args.only not in (spec["key"], name):
                continue
            out = VIDEOS / f"{name}.mp4"
            stamp = out.with_suffix(".sha256")
            done = out.exists() and stamp.exists() and stamp.read_text() == fingerprint(spec, lang)
            if done and not args.force:
                print(f"  {out.name}: up to date")
                continue
            tasks.append((spec, lang, out))
    if tasks:
        Voice()  # the model, downloaded once
    with ProcessPoolExecutor(max_workers=max(1, args.jobs)) as pool:
        for _ in pool.map(make_one, tasks):
            pass


if __name__ == "__main__":
    main()
