from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.sessions import SessionMiddleware

from app.api import (
    admin,
    archives,
    auth,
    explore,
    games,
    notifications,
    picks,
    reviews,
    shares,
    users,
    videos,
)
from app.bootstrap import ensure_bootstrap_admin
from app.core.config import get_settings
from app.db.session import SessionLocal

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with SessionLocal() as db:
        await ensure_bootstrap_admin(db)
    yield


app = FastAPI(
    title=settings.app_name,
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Session cookie is only used by authlib to hold the OAuth state between redirect and callback.
app.add_middleware(
    SessionMiddleware,
    secret_key=settings.secret_key,
    same_site="lax",
    https_only=settings.cookie_secure,
)

api = APIRouter(prefix="/api")
api.include_router(auth.router)
api.include_router(admin.router)
api.include_router(archives.router)
api.include_router(games.router)
api.include_router(shares.router)
api.include_router(users.router)
api.include_router(users.me_router)
api.include_router(videos.router)
api.include_router(explore.router)
api.include_router(reviews.router)
api.include_router(notifications.router)
api.include_router(picks.router)


@api.get("/health", tags=["meta"])
async def health() -> dict[str, str]:
    return {"status": "ok", "version": get_settings().version}


app.include_router(api)
