# Rahyaab

A game-based stream and career guidance app for Pakistani students in classes 8–12. Students play a short story game, "Your Year", on an ordinary Android phone; from their choices and puzzles the app estimates their interests and abilities and suggests three education paths they are eligible for, with reasons and a Plan B. Families read the result through a WhatsApp link; teachers follow their classes on a dashboard.

Final Year Project, BS Computer Science, Riphah International University (2026–27). Team: Zahid Bashir, Hamza Butt, Muhammad Daniyal Sarwar. Supervisor: Zeeshan Ali.

## Repository layout

| Folder | What | Start here |
|---|---|---|
| `frontend/mobile/` | Student app: Expo SDK 58, React Native, TypeScript | `frontend/mobile/README.md` |
| `frontend/dashboard/` | Teacher and admin dashboard: React + Vite (FYP-2) | `frontend/dashboard/README.md` |
| `backend/api/` | API: FastAPI, Python 3.13, Alembic migrations | `backend/README.md` |
| `backend/scoring/` | Scoring models: interests (M1), abilities (M2), ranking and eligibility (M3) | `backend/README.md` |
| `database/` | PostgreSQL 16 schema design, role set-up, development seed | `database/README.md` |
| `infra/docker/` | Docker Compose for local development and the pilot server; Caddy | `docs/devops/DEPLOYMENT.md` |
| `infra/k8s/` | Unused draft Kubernetes manifests, not checked in CI or deployed; the pilot deploys with Docker Compose over SSH | `docs/devops/DEPLOYMENT.md` §7 |
| `infra/backup/` | Nightly encrypted, off-site database backup image | `infra/backup/Dockerfile` |
| `.github/` | CI/CD workflows, Dependabot, PR and issue templates | `docs/devops/CI_CD.md` |
| `design/` | Brand, design tokens, screen designs, game design and framework data; the original game design documents in `design/game/sources/` | `design/README.md` |
| `docs/` | SRS, MVP, plan, architecture, API spec, security, privacy, tests, research | `docs/README.md`; to review the project, `docs/project/AUDIT_GUIDE.md` |
| `project-summary/` | One-page overview of the project so far | `project-summary/README.md` |
| `archive/` | Read-only: superseded work (Big Five demo, RIASEC browser game, draw.io diagrams), the earlier prototypes (`archive/prototypes/`) and the stand-alone game builds G1–G4 (`archive/games/`) that the app's games were ported from | `docs/game/GAMES_INTEGRATION.md` |

## Quick start

You need Git, Node.js 24 with pnpm 12, Python 3.13 with [uv](https://docs.astral.sh/uv/), and Docker Desktop; for the app also Android Studio (SDK and emulator) and JDK 17. **New computer:** `docs/project/NEW_DEVICE_SETUP.md` (every step, debugging, and errors we have already solved). Team workflow: `docs/project/GETTING_STARTED.md`.

```bash
cd backend/api && uv sync && uv run pytest
```

```bash
cd frontend/mobile && pnpm install && pnpm android
```

```bash
cd infra/docker && cp .env.example .env && docker compose up -d db api
```

## How work flows

1. Pick an issue on the GitHub project board and create a branch (`feat/…`, `fix/…`, `docs/…`).
2. Open a pull request; the `ci` and `security` workflows must pass and a teammate reviews it.
3. Merge with **"Squash and merge"** by default (one commit per pull request, credited to its author); "Create a merge commit" and "Rebase and merge" are also allowed. `main` deploys to staging automatically; a `v*` tag deploys to production after approval (`docs/devops/CI_CD.md`).

Rules that apply to every change are in `docs/project/CONTRIBUTING.md`. Never commit secrets, real student data or `.env` files; the CI secret scan blocks them.

## Licence

Copyright © 2026 Hamza Butt, Zahid Bashir and Daniyal Sarwar. **All rights reserved**; see [`LICENSE`](LICENSE). Third-party components keep their own licences, and O*NET-derived data is used under CC BY 4.0 with attribution.
