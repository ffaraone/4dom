"""Password login (bootstrap/admin) and social login.

Accounts are created in the backoffice; a social login only succeeds when a user with the
same e-mail already exists and is active. The first successful social login links the
provider account to the user.
"""

from urllib.parse import urlencode

from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.config import get_settings
from app.core.security import create_access_token, verify_password
from app.models.user import OAuthAccount, User
from app.schemas.user import LoginRequest, ProvidersOut, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()

oauth = OAuth()
if "google" in settings.enabled_providers:
    oauth.register(
        name="google",
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
        server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
        client_kwargs={"scope": "openid email profile"},
    )
if "github" in settings.enabled_providers:
    oauth.register(
        name="github",
        client_id=settings.github_client_id,
        client_secret=settings.github_client_secret,
        access_token_url="https://github.com/login/oauth/access_token",  # nosec B106: a URL
        authorize_url="https://github.com/login/oauth/authorize",
        api_base_url="https://api.github.com/",
        client_kwargs={"scope": "read:user user:email"},
    )


def set_auth_cookie(response: Response, user: User) -> None:
    response.set_cookie(
        settings.cookie_name,
        create_access_token(user.id),
        max_age=settings.access_token_expire_minutes * 60,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )


def user_out(user: User) -> UserOut:
    out = UserOut.model_validate(user)
    out.has_password = bool(user.password_hash)
    return out


@router.get("/providers", response_model=ProvidersOut)
async def providers() -> ProvidersOut:
    return ProvidersOut(providers=settings.enabled_providers)


@router.post("/login", response_model=UserOut)
async def login(payload: LoginRequest, response: Response, db: DB) -> UserOut:
    ident = payload.identifier.strip().lower()
    column = User.email if "@" in ident else User.username
    user = (await db.execute(select(User).where(column == ident))).scalar_one_or_none()
    if (
        user is None
        or not user.is_active
        or not verify_password(payload.password, user.password_hash)
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid credentials")
    set_auth_cookie(response, user)
    return user_out(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> None:
    response.delete_cookie(settings.cookie_name, path="/")


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> UserOut:
    return user_out(user)


def _frontend_redirect(**params: str) -> RedirectResponse:
    query = f"?{urlencode(params)}" if params else ""
    return RedirectResponse(f"{settings.frontend_url}/login{query}")


@router.get("/{provider}/login")
async def oauth_login(provider: str, request: Request):
    if provider not in settings.enabled_providers:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "provider not configured")
    client = oauth.create_client(provider)
    redirect_uri = f"{settings.backend_url}/api/auth/{provider}/callback"
    return await client.authorize_redirect(request, redirect_uri)


async def _fetch_identity(provider: str, client, token) -> tuple[str, str, str]:
    """Return (provider_account_id, email, name)."""
    if provider == "google":
        info = token.get("userinfo") or await client.userinfo(token=token)
        if not info.get("email_verified", True):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "e-mail not verified")
        return str(info["sub"]), info["email"], info.get("name") or info["email"]
    if provider == "github":
        profile = (await client.get("user", token=token)).json()
        email = profile.get("email")
        if not email:
            emails = (await client.get("user/emails", token=token)).json()
            primary = next((e for e in emails if e.get("primary") and e.get("verified")), None)
            email = primary["email"] if primary else None
        if not email:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "no verified e-mail on GitHub account")
        return str(profile["id"]), email, profile.get("name") or profile.get("login") or email
    raise HTTPException(status.HTTP_404_NOT_FOUND, "provider not configured")


@router.get("/{provider}/callback")
async def oauth_callback(provider: str, request: Request, db: DB):
    if provider not in settings.enabled_providers:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "provider not configured")
    client = oauth.create_client(provider)
    try:
        token = await client.authorize_access_token(request)
    except OAuthError as exc:
        return _frontend_redirect(error=f"{provider}: {exc.error}")

    account_id, email, _name = await _fetch_identity(provider, client, token)
    email = email.lower()

    linked = (
        await db.execute(
            select(OAuthAccount).where(
                OAuthAccount.provider == provider, OAuthAccount.provider_account_id == account_id
            )
        )
    ).scalar_one_or_none()
    if linked:
        user = await db.get(User, linked.user_id)
    else:
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            return _frontend_redirect(error="not_invited", email=email)
        db.add(OAuthAccount(user_id=user.id, provider=provider, provider_account_id=account_id))
        await db.commit()

    if user is None or not user.is_active:
        return _frontend_redirect(error="inactive")

    response = RedirectResponse(f"{settings.frontend_url}/")
    set_auth_cookie(response, user)
    return response
