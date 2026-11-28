.PHONY: up down logs backend frontend test lint migrate revision

up:            ## start the whole stack with docker compose
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f

backend:       ## run the API locally (inside the devcontainer or with a local venv)
	cd backend && uv run alembic upgrade head && uv run uvicorn app.main:app --reload --port 8000

frontend:      ## run the vite dev server
	cd frontend && npm run dev

test:
	cd backend && uv run pytest -q
	cd frontend && npm test -- --run

lint:
	cd backend && uv run ruff check . && uv run ruff format --check .
	cd frontend && npm run lint && npm run typecheck

migrate:
	cd backend && uv run alembic upgrade head

revision:      ## make revision m="message"
	cd backend && uv run alembic revision --autogenerate -m "$(m)"
