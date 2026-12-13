"""Profile photos (F8.13): whatever the browser sends is opened, checked and re-encoded, so
what is stored and served is a plain square WebP with no metadata (no EXIF, no location)."""

from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

AVATAR_SIZE = 512
# larger files are refused before they are decoded
MAX_SIDE = 4096
FORMATS = frozenset({"JPEG", "PNG", "WEBP"})


class NotAnImage(Exception):
    """The upload is not a picture we accept."""


def _has_alpha(img: Image.Image) -> bool:
    return img.mode in ("RGBA", "LA", "PA") or (img.mode == "P" and "transparency" in img.info)


def avatar_webp(data: bytes) -> bytes:
    """A ``AVATAR_SIZE`` square WebP of the picture, centre-cropped and turned upright."""
    try:
        with Image.open(BytesIO(data)) as img:
            if img.format not in FORMATS:
                raise NotAnImage(f"format {img.format or 'unknown'}")
            width, height = img.size
            if width > MAX_SIDE or height > MAX_SIDE:
                raise NotAnImage(f"{width}x{height} is larger than {MAX_SIDE} a side")
            img.load()
            upright = ImageOps.exif_transpose(img)
            picture = upright.convert("RGBA" if _has_alpha(upright) else "RGB")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise NotAnImage(str(exc) or type(exc).__name__) from exc
    square = ImageOps.fit(picture, (AVATAR_SIZE, AVATAR_SIZE), Image.Resampling.LANCZOS)
    out = BytesIO()
    # no exif= and no icc_profile=: nothing of the original file's metadata is written
    square.save(out, "WEBP", quality=85, method=4)
    return out.getvalue()
