"""API errors with a stable code the frontend translates.

Every error response has ``{"detail": {"code", "message", "params"}}``: ``code`` is part of the
API contract (renamed only together with the frontend catalogue), ``message`` is a short
English sentence for logs and API clients, ``params`` the values the translation needs.
FastAPI's own 422 validation errors keep their list shape.
"""

from typing import Any

from fastapi import HTTPException

from app.domino.engine import DOMINO_ERROR_CODES, DominoError

API_ERROR_CODES = frozenset(
    {
        "auth.admin_only",
        "avatar.invalid_image",
        "avatar.too_large",
        "auth.email_not_verified",
        "auth.invalid_credentials",
        "auth.no_verified_email",
        "auth.not_authenticated",
        "auth.owner_only",
        "auth.provider_not_configured",
        "games.forced_thinking",
        "games.invalid_setup",
        "games.locked",
        "games.move_not_found",
        "games.no_move_to_undo",
        "games.not_found",
        "games.owner_only",
        "games.read_only",
        "games.stale",
        "archives.invalid_archive",
        "archives.not_enabled",
        "archives.invalid_game",
        "archives.invalid_video",
        "archives.not_archive",
        "archives.too_large",
        "archives.unsupported_version",
        "picks.not_public",
        "ratings.not_public",
        "reviews.not_pending",
        "reviews.reason_required",
        "ratings.own_content",
        "shares.invalid_user",
        "shares.not_found",
        "users.cannot_block_admin",
        "users.cannot_delete_self",
        "users.cannot_demote_self",
        "users.email_taken",
        "users.not_found",
        "users.owner_changes_roles_only",
        "users.owner_edited_by_owner_only",
        "users.username_taken",
        "videos.already_public",
        "videos.no_cover",
        "videos.not_found",
        "videos.not_mp4",
        "videos.not_same_video",
        "videos.poster_invalid",
        "videos.quota_exceeded",
        "videos.review_required",
        "videos.too_large",
    }
)
# Codes of the ?error= parameter on the redirect back to /login after a social login.
LOGIN_REDIRECT_CODES = frozenset({"inactive", "not_invited", "oauth_failed"})
ERROR_CODES = API_ERROR_CODES | DOMINO_ERROR_CODES


class ApiError(HTTPException):
    def __init__(self, status_code: int, code: str, message: str, **params: Any) -> None:
        super().__init__(status_code, detail={"code": code, "message": message, "params": params})
        self.code = code


def domino_error(status_code: int, exc: DominoError) -> ApiError:
    """The API error for a rules violation, keeping the engine's code and params."""
    return ApiError(status_code, exc.code, str(exc), **exc.params)
