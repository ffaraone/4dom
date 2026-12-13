"""Plain text from a game's Markdown description (F8.24), for the excerpt on cards.

The description itself is rendered by the browser (without raw HTML or images); this only
needs to read well, not to be a full Markdown parser.
"""

import re

EXCERPT_LENGTH = 160

_RULES = [
    (re.compile(r"^\s*(```|~~~).*$", re.M), ""),  # code fences
    (re.compile(r"<[^>\n]+>"), ""),  # HTML tags: never rendered anyway
    (re.compile(r"!\[([^\]]*)\]\([^)]*\)"), r"\1"),  # images: their alt text
    (re.compile(r"\[([^\]]*)\]\([^)]*\)"), r"\1"),  # links: their text
    (re.compile(r"^\s{0,3}(#{1,6}|>+|[-*+]|\d+[.)])\s+", re.M), ""),  # headings, quotes, lists
    (re.compile(r"^\s*\[[ xX]\]\s+", re.M), ""),  # task list boxes
    (re.compile(r"^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-*:?\s*$", re.M), ""),  # table rules
    (re.compile(r"^\s*([-*_]\s*){3,}$", re.M), ""),  # horizontal rules
    (re.compile(r"\|"), " "),  # table cells
    # emphasis and code marks at the edge of a word, so snake_case stays
    (re.compile(r"(?<!\w)(\*\*|__|\*|_|~~|`)(?=\S)|(?<=\S)(\*\*|__|\*|_|~~|`)(?!\w)"), ""),
]


def plain_text(markdown: str) -> str:
    text = markdown
    for pattern, repl in _RULES:
        text = pattern.sub(repl, text)
    return " ".join(text.split())


def excerpt(markdown: str | None, length: int = EXCERPT_LENGTH) -> str | None:
    """The first ``length`` characters of the text, cut at a word, or None when empty."""
    if not markdown:
        return None
    text = plain_text(markdown)
    if len(text) <= length:
        return text or None
    cut = text[: length + 1].rsplit(" ", 1)[0] if " " in text[:length] else text[:length]
    return cut.rstrip(" ,.;:-") + "…"
