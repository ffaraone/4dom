"""Maintenance commands: `uv run python -m app.cli --help`."""

import asyncio
import time

import typer
from sqlalchemy import select

from app.core.security import hash_password
from app.core.storage import get_storage
from app.db import session
from app.models.user import User, UserRole
from app.models.video import Video, video_keys

cli = typer.Typer(help="4dom maintenance commands")


@cli.command()
def create_user(
    email: str,
    name: str,
    username: str | None = typer.Option(None, help="optional login name (besides the e-mail)"),
    password: str | None = typer.Option(None, help="omit for social-login only accounts"),
    admin: bool = typer.Option(False, help="grant the admin role"),
) -> None:
    """Create an account (what the backoffice does, from the terminal)."""

    async def run() -> None:
        async with session.SessionLocal() as db:
            exists = (
                await db.execute(select(User).where(User.email == email.lower()))
            ).scalar_one_or_none()
            if exists:
                typer.echo(f"{email} already exists", err=True)
                raise typer.Exit(1)
            db.add(
                User(
                    email=email.lower(),
                    username=username.lower() if username else None,
                    name=name,
                    role=UserRole.admin if admin else UserRole.user,
                    password_hash=hash_password(password) if password else None,
                )
            )
            await db.commit()
            typer.echo(f"created {email}")

    asyncio.run(run())


async def prune_media_files(dry_run: bool = False, min_age: float = 3600) -> list[str]:
    """Delete stored video files and profile photos that no row points to (left over after a
    crash), and temporary upload files older than an hour. Files younger than an hour are
    kept, so an upload in progress is never touched."""
    storage = get_storage()
    async with session.SessionLocal() as db:
        videos = (await db.execute(select(Video))).scalars().all()
        avatars = (await db.execute(select(User.avatar_key))).scalars().all()
    known = {key for video in videos for key in video_keys(video)}
    known |= {key for key in avatars if key}
    removed = []
    # imports/ and exports/ hold only files in use by a request: what is left is a leftover
    stored = [k for p in ("videos", "avatars", "imports", "exports") for k in storage.keys(p)]
    for key, mtime in stored:
        if key in known:
            continue
        if time.time() - mtime < min_age:
            # an upload in progress, or a file moved into place just before its row is saved
            continue
        removed.append(key)
        if not dry_run:
            storage.delete(key)
    return removed


@cli.command()
def prune_media(dry_run: bool = typer.Option(False, help="list the files, delete nothing")) -> None:
    """Delete video files that no saved video points to. Safe to run at any time."""
    removed = asyncio.run(prune_media_files(dry_run))
    for key in removed:
        typer.echo(key)
    typer.echo(f"{'would delete' if dry_run else 'deleted'} {len(removed)} file(s)")


if __name__ == "__main__":
    cli()
