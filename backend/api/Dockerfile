# Rahyaab API image. Build from the repository root:
#   docker build -f backend/api/Dockerfile -t rahyaab-api .
# Multi-stage, non-root, no build tools in the final image. The same image runs the API, the jobs
# worker (python -m rahyaab_api.jobs) and migrations (alembic upgrade head).
FROM python:3.13-slim AS build
ENV PIP_NO_CACHE_DIR=1 PYTHONDONTWRITEBYTECODE=1 UV_COMPILE_BYTECODE=0 UV_LINK_MODE=copy
RUN pip install uv==0.9.*
WORKDIR /app
COPY backend/scoring/ backend/scoring/
COPY backend/api/pyproject.toml backend/api/uv.lock backend/api/
WORKDIR /app/backend/api
# Dependencies first (cached layer); uv.lock is required: --frozen fails if it is missing or stale.
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/api/ ./
RUN uv sync --frozen --no-dev

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/app/backend/api/.venv/bin:$PATH"
RUN useradd --uid 10001 --create-home app \
 && mkdir -p /backups && chown 10001:10001 /backups   # a new named volume copies this owner
WORKDIR /app/backend/api
COPY --from=build /app/backend /app/backend
COPY database/schema.sql /app/database/schema.sql
# streams.json and scoring.json: the rules and scoring settings the results use (routers/results.py);
# vignettes.json: the counsellor panel's profiles (routers/research.py); work_values.json: the value moments;
# courses.json and concepts.json: the course ids and topics My courses and school courses accept (FR-111, FR-115).
# tests/test_image_files.py checks every file the API reads is listed here.
COPY design/game/frameworks/streams.json design/game/frameworks/scoring.json design/game/frameworks/vignettes.json      design/game/frameworks/work_values.json design/game/frameworks/courses.json      design/game/frameworks/concepts.json design/game/frameworks/stages.json /app/design/game/frameworks/
# The design tokens the family page uses for its colours (routers/parent.py, /p/static/tokens.css)
COPY design/tokens/tokens.css /app/design/tokens/tokens.css
USER 10001
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/v1/health')"
# The API is reachable only through the reverse proxy (Caddy), which sets X-Forwarded-For itself.
# uvicorn trusts that header only from FORWARDED_ALLOW_IPS (it reads the variable itself): by default the
# Docker networks and the container's own loopback, so the per-IP rate limits see the student's real IP and
# nobody else can fake it (teammate audit F3). Set it to the proxy's address if it runs elsewhere.
# Never publish port 8000 to the internet.
ENV FORWARDED_ALLOW_IPS="172.16.0.0/12,127.0.0.1"
CMD ["uvicorn", "rahyaab_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", "--proxy-headers"]
