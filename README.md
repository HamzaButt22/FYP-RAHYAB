# Rahyaab

A game-based stream and career guidance app for Pakistani students in classes 8–12. Students play a short story game, "Your Year", on an ordinary Android phone; from their choices and puzzles the app estimates their interests and abilities and suggests three education paths they are eligible for, with reasons and a Plan B. Families read the result through a WhatsApp link; teachers follow their classes on a dashboard.

Final Year Project, BS Computer Science, Riphah International University (2026–27). Team: Zahid Bashir, Hamza Butt, Muhammad Daniyal Sarwar. Supervisor: Zeeshan Ali.

## Status: FYP-I and FYP-II

The FYP-I report (*RahYaab Part 1 documentation*) sets the scope. Its diagrams and logical design are in [`docs/university/fyp1-diagrams/`](docs/university/fyp1-diagrams/) and `docs/university/RahYaab - Logical Design.docx`.

| | What | Where |
|---|---|---|
| **FYP-I: built** | Student onboarding with a class code and age gate; paper consent slip claim | `frontend/mobile/`, `backend/api/` |
| | Weekly play loop: Week 0 practice and three games (Naya Shehar, Valley Explorer, Apna Mela) | `frontend/mobile/` |
| | Encrypted offline outbox (SQLite + SQLCipher) and batch sync | `frontend/mobile/` |
| | FastAPI + PostgreSQL 16: join, consent, event validation, quarantine | `backend/api/`, `database/` |
| | Teacher and admin web dashboard with MFA (React + Vite) | `frontend/dashboard/` |
| **FYP-II: built early** (in the code, evaluated in FYP-II) | Interest and ability models (M1 Thurstonian, M2 Rasch) and the recommendation pipeline (M3) | `backend/scoring/`, `tools/ml_experiments/` |
| | Results screen with "Why this?", parent report share link | `frontend/mobile/`, `backend/api/` (results, share links, parent) |
| | Courses, Skill Labs and topic checks (extra work beyond the report) | `frontend/mobile/`, `backend/api/` (courses) |
| **FYP-II: not done yet** | Hosted deployment; school pilot and validation studies (V2–V8) | `docs/devops/DEPLOYMENT.md`, `docs/project/SCIENTIFIC_BASIS.md` |

## Repository layout

| Folder | What | Start here |
|---|---|---|
| `frontend/mobile/` | Student app: Expo SDK 58, React Native, TypeScript | `frontend/mobile/README.md` |
| `frontend/dashboard/` | Teacher and admin dashboard: React + Vite, MFA | `frontend/dashboard/README.md` |
| `backend/api/` | API: FastAPI, Python 3.13, Alembic migrations | `backend/README.md` |
| `backend/scoring/` | Scoring models (FYP-II, built early): interests (M1), abilities (M2), ranking and eligibility (M3) | `backend/README.md` |
| `database/` | PostgreSQL 16 schema design, role set-up, development seed | `database/README.md` |
| `infra/docker/` | Docker Compose for local development and the pilot server; Caddy | `docs/devops/DEPLOYMENT.md` |
| `infra/backup/` | Nightly encrypted, off-site database backup image | `infra/backup/Dockerfile` |
| `.github/` | CI/CD workflows, Dependabot, PR and issue templates | `docs/devops/CI_CD.md` |
| `tools/` | Development and CI scripts (docs audit, content checks, seeds) and the ML experiments | `tools/dev.py` |
| `design/` | Brand, design tokens, screen designs, game design and framework data; the original game design documents in `design/game/sources/` | `design/README.md` |
| `docs/` | SRS, MVP, plan, architecture, API spec, security, privacy, tests, research; FYP-I report diagrams in `docs/university/` | `docs/README.md`; to review the project, `docs/project/AUDIT_GUIDE.md` |
| `archive/` | Read-only history: superseded designs and documents, old diagram sets, draft Kubernetes manifests, the earlier prototypes and the stand-alone game builds G1–G4 that the app's games were ported from | [`archive/README.md`](archive/README.md) |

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
