"""Pictures users upload: profile photos (F8.13) and video posters (F8.11).

Whatever the browser sends is opened, checked and re-encoded, so what is stored and served is
a plain image with no metadata (no EXIF, no location)."""

from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

AVATAR_SIZE = 512
# a poster is at most this wide (a card shows it much smaller)
POSTER_WIDTH = 1280
# larger files are refused before they are decoded
MAX_SIDE = 4096
FORMATS = frozenset({"JPEG", "PNG", "WEBP"})


class NotAnImage(Exception):
    """The upload is not a picture we accept."""


def _has_alpha(img: Image.Image) -> bool:
    return img.mode in ("RGBA", "LA", "PA") or (img.mode == "P" and "transparency" in img.info)


def _open(data: bytes) -> Image.Image:
    """The picture, upright, in RGB or RGBA; ``NotAnImage`` for anything else."""
    try:
        with Image.open(BytesIO(data)) as img:
            if img.format not in FORMATS:
                raise NotAnImage(f"format {img.format or 'unknown'}")
            width, height = img.size
            if width > MAX_SIDE or height > MAX_SIDE:
                raise NotAnImage(f"{width}x{height} is larger than {MAX_SIDE} a side")
            img.load()
            upright = ImageOps.exif_transpose(img)
            return upright.convert("RGBA" if _has_alpha(upright) else "RGB")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise NotAnImage(str(exc) or type(exc).__name__) from exc


def avatar_webp(data: bytes) -> bytes:
    """A ``AVATAR_SIZE`` square WebP of the picture, centre-cropped and turned upright."""
    picture = _open(data)
    square = ImageOps.fit(picture, (AVATAR_SIZE, AVATAR_SIZE), Image.Resampling.LANCZOS)
    out = BytesIO()
    # no exif= and no icc_profile=: nothing of the original file's metadata is written
    square.save(out, "WEBP", quality=85, method=4)
    return out.getvalue()


def poster_jpeg(data: bytes) -> bytes:
    """A JPEG of the picture, at most ``POSTER_WIDTH`` wide, on white where it was clear."""
    picture = _open(data)
    if picture.mode == "RGBA":
        flat = Image.new("RGB", picture.size, "white")
        flat.paste(picture, mask=picture.getchannel("A"))
        picture = flat
    if picture.width > POSTER_WIDTH:
        height = max(1, round(picture.height * POSTER_WIDTH / picture.width))
        picture = picture.resize((POSTER_WIDTH, height), Image.Resampling.LANCZOS)
    out = BytesIO()
    picture.save(out, "JPEG", quality=82, optimize=True)
    return out.getvalue()
