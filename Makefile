.PHONY: up start stop down logs build test format bandit bash backend frontend migrate revision seed sample sample-media screenshots geoip docs-serve docs-build

# --- host side: everything runs in the dev image ---------------------------------------
up:            ## start db + api + frontend (http://localhost:5173)
	docker compose up --build app frontend

start:         ## same stack in the background: it keeps running after you log out
	docker compose up --build --detach app frontend
	@echo "4dom is running on http://localhost:5173 (make logs to follow, make stop to stop)"

stop:          ## stop the background stack (containers and data are kept)
	docker compose stop

down:          ## stop and remove the containers (the database in ./pg_data is kept)
	docker compose down

logs:
	docker compose logs -f app frontend

build:         ## rebuild the dev image
	docker compose build app

test:          ## ruff + pytest against test_db, then the frontend checks
	docker compose run --rm app_test
	docker compose run --rm frontend_test

format:        ## ruff --fix + ruff format (prettier: npm run format in frontend/)
	docker compose run --rm format

bandit:
	docker compose run --rm bandit

bash:          ## a shell in the dev image
	docker compose run --rm bash

seed:          ## demo accounts and games through the API (stack must be up)
	docker compose exec -w /app/backend app uv run python scripts/seed_demo.py

sample:        ## sample users, games, videos and ratings (stack must be up); args="--reset --lang es-ES"
	docker compose exec -w /app/backend app uv run python scripts/seed_sample.py $(args)

sample-media:  ## sample profile photos and commented videos (frontend must be up); args="--force"
	docker compose --profile tools run --rm sample_media bash -c "pip install -q --root-user-action=ignore \
	  playwright==1.49.0 kokoro-onnx soundfile imageio-ffmpeg \
	  && python3 scripts/make_sample_media.py $(args); \
	  status=\$$?; chown -R \$$(stat -c %u:%g /app) scripts/sample; exit \$$status"

screenshots:   ## regenerate docs/screenshots (English and Spanish) on a throw-away stack
	./scripts/screenshots.sh

geoip:         ## download the DB-IP Lite city database into geoip/ (login places; monthly)
	docker compose run --rm -w /app/backend bash uv run python scripts/download_geoip.py

docs-serve:    ## user guide with live reload on http://localhost:8001
	docker compose run --rm --service-ports docs

docs-build:    ## build the user guide into ./site (strict: fails on warnings/broken links)
	docker compose run --rm docs uvx --with-requirements docs/requirements.txt mkdocs build --strict

# --- inside the container (devcontainer terminal) -------------------------------------
backend:       ## alembic upgrade head + uvicorn --reload on :8000
	cd backend && uv run alembic upgrade head && uv run uvicorn app.main:app --host 0.0.0.0 --reload --port 8000

frontend:      ## vite on :5173 (proxies /api to the backend)
	cd frontend && npm run dev -- --host 0.0.0.0

migrate:
	cd backend && uv run alembic upgrade head

revision:      ## make revision m="message"
	cd backend && uv run alembic revision --autogenerate -m "$(m)"
