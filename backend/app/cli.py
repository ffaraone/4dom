"""Maintenance commands: `uv run python -m app.cli --help`."""

import asyncio

import typer
from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.user import User, UserRole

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
        async with SessionLocal() as db:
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


if __name__ == "__main__":
    cli()
