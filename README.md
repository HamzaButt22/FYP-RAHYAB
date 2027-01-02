<div align="center">

<img src="design/brand/store/play-feature-graphic-1024x500.png" alt="Rahyaab: Play your year. Find your raah." width="820">

**A game-based stream and career guidance app for Pakistani students in classes 8–12.**

[![ci](https://github.com/HamzaButt22/FYP-RAHYAB/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/HamzaButt22/FYP-RAHYAB/actions/workflows/ci.yml) [![security](https://github.com/HamzaButt22/FYP-RAHYAB/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/HamzaButt22/FYP-RAHYAB/actions/workflows/security.yml) ![Expo SDK 58](https://img.shields.io/badge/Expo_SDK-58-000020?logo=expo&logoColor=white) ![React Native 0.88](https://img.shields.io/badge/React_Native-0.88-61DAFB?logo=react&logoColor=black) ![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.13-009688?logo=fastapi&logoColor=white) ![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white) ![Licence: all rights reserved](https://img.shields.io/badge/licence-all_rights_reserved-lightgrey)

[About](#about) · [Screens](#screens) · [Status](#project-status-fyp-i-and-fyp-ii) · [Architecture](#architecture) · [Getting started](#getting-started) · [Documentation](#documentation) · [Team](#team)

</div>

---

## About

Students in Pakistan choose an academic group at about 14 (end of class 8), again at about 16 (Intermediate: Pre-Medical, Pre-Engineering, ICS, Commerce, Arts and others), and then a university field. Most make these choices without guidance and under family pressure.

**Rahyaab** turns that guidance into a short game. Students play on an ordinary Android phone, even offline. From the choices they make and the puzzles they solve, the app estimates their **interests** and **abilities** and suggests **three education paths they are eligible for**, each with its reasons and a Plan B. Families read the result through a WhatsApp link; teachers and counsellors follow their classes on a web dashboard.

Final Year Project, BS Computer Science, **Riphah International University** (2026–27).

## Highlights

| Feature | What it means |
|---|---|
| **Game, not a questionnaire** | A weekly play loop: Week 0 practice, then three games (*Naya Shehar*, *Valley Explorer*, *Apna Mela*) with choices, puzzles and a story |
| **Works offline** | Play is saved to an encrypted outbox on the phone (SQLite + SQLCipher) and synced in batches when a connection is available |
| **Private by design** | Names and parent contacts are encrypted and shown only to class staff and the verified parent; consent on paper or by a private, one-time link; a shared report needs a one-time code; no third-party SDK receives student data (ADR-0007) |
| **Explains itself** | Every suggestion comes with "Why this?" and a Plan B, written at a Grade 6 reading level |
| **For the whole circle** | Students play, families read a report link, teachers and admins use a dashboard with two-step (MFA) sign-in |
| **Accessible** | Read-aloud, larger text, high contrast, reduced motion, button controls instead of timers |

## Screens

<div align="center">
<img src="docs/assets/readme/screen-designs.jpg" alt="Screen designs: plan your week, a choice scene, the Blueprint result, the family report" width="900">
<br>
<sub><b>Screen designs</b> (Play Store mock-ups from <code>design/screens/</code>): plan your week, a choice scene, the Blueprint result and the family report. These are designs, not screenshots of the build.</sub>
</div>

### The three games

<table>
  <tr>
    <td align="center" width="34%"><img src="docs/assets/readme/game-naya-shehar.jpg" alt="Naya Shehar" width="100%"><br><b>Naya Shehar</b><br><sub>Rebuild a town after a flood: stories, choices and planning puzzles</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/game-apna-mela.jpg" alt="Apna Mela" width="100%"><br><b>Apna Mela</b><br><sub>Help at the stalls of a fair; pick the jobs you would enjoy</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/game-valley-explorer.jpg" alt="Valley Explorer" width="100%"><br><b>Valley Explorer</b><br><sub>Explore a valley and solve map and pattern puzzles</sub></td>
  </tr>
</table>

<sub>Screenshots of the stand-alone game builds (<code>archive/games/</code>). The app runs adapted copies of these games (<a href="docs/game/GAMES_INTEGRATION.md">GAMES_INTEGRATION.md</a>).</sub>

## Project status: FYP-I and FYP-II

The FYP-I report (*RahYaab Part 1 documentation*) sets the scope. Its diagrams and logical design are in [`docs/university/fyp1-diagrams/`](docs/university/fyp1-diagrams/) and [`docs/university/RahYaab - Logical Design.docx`](docs/university/RahYaab%20-%20Logical%20Design.docx).

| Stage | What | Where |
|---|---|---|
| ✅ **FYP-I: built** | Student onboarding with a class code and age gate; paper consent slip claim | `frontend/mobile/`, `backend/api/` |
| | Weekly play loop: Week 0 practice and three games (Naya Shehar, Valley Explorer, Apna Mela) | `frontend/mobile/` |
| | Encrypted offline outbox (SQLite + SQLCipher) and batch sync | `frontend/mobile/` |
| | FastAPI + PostgreSQL 16: join, consent, event validation, quarantine | `backend/api/`, `database/` |
| | Teacher and admin web dashboard with MFA (React + Vite) | `frontend/dashboard/` |
| 🔷 **FYP-II: built early** | Interest and ability models (M1 Thurstonian, M2 Rasch) and the recommendation pipeline (M3) | `backend/scoring/`, `tools/ml_experiments/` |
| | Results screen with "Why this?", parent report share link | `frontend/mobile/`, `backend/api/` |
| | Courses, Skill Labs and topic checks (extra work beyond the report) | `frontend/mobile/`, `backend/api/` |
| ⏳ **FYP-II: not done yet** | Hosted deployment; school pilot and validation studies (V2–V8) | [`DEPLOYMENT.md`](docs/devops/DEPLOYMENT.md), [`SCIENTIFIC_BASIS.md`](docs/project/SCIENTIFIC_BASIS.md) |

"Built early" means the code exists and is tested; it is evaluated as part of FYP-II.

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Student phone (Android, offline-first)"]
    App["Rahyaab app<br/>Expo SDK 58 · React Native"]
    Outbox[("Encrypted outbox<br/>SQLite + SQLCipher")]
    App --> Outbox
  end
  subgraph Server["Server (Docker Compose)"]
    Caddy["Caddy<br/>HTTPS"]
    API["API<br/>FastAPI · Python 3.13"]
    Scoring["Scoring package<br/>M1 · M2 · M3 (FYP-II)"]
    DB[("PostgreSQL 16")]
    Caddy --> API
    API --> Scoring
    API --> DB
  end
  Dashboard["Teacher and admin dashboard<br/>React + Vite · MFA"]
  Parent["Family report<br/>web link (FYP-II)"]
  Outbox -- "batch sync" --> Caddy
  Dashboard --> Caddy
  Parent --> Caddy
```

<details>
<summary><b>FYP-I high-level module diagram</b></summary>
<br>
<div align="center"><img src="docs/university/fyp1-diagrams/rahyaab-high-level-modules.svg" alt="High-level module diagram" width="760"></div>
<br>
The full FYP-I set (activity, use case, three system sequence diagrams and the ERD) is in <a href="docs/university/fyp1-diagrams/"><code>docs/university/fyp1-diagrams/</code></a>, as SVG and editable draw.io files.
</details>

### Tech stack

| Part | Technology |
|---|---|
| **Mobile app** | Expo SDK 58, React Native 0.88, React 19, TypeScript, Expo Router, expo-sqlite with SQLCipher, Reanimated, inkjs |
| **Dashboard** | React 19, Vite 8, TypeScript, Vitest |
| **API** | FastAPI, SQLAlchemy 2, Alembic, Python 3.13, uv |
| **Scoring** | Python package `rahyaab_scoring`: Thurstonian IRT (M1), Rasch (M2), eligibility rules and ranking (M3) |
| **Database** | PostgreSQL 16 with separate roles, append-only raw events and an audit log |
| **Infrastructure** | Docker Compose, Caddy, nightly encrypted backups, GitHub Actions (CI, security, release, EAS mobile build) |
| **Security checks** | CodeQL, gitleaks, bandit, pip-audit, pnpm audit, Dependabot |

## Repository layout

```
FYP-RAHYAB/
├── frontend/
│   ├── mobile/        Student app (Expo, React Native, TypeScript)
│   └── dashboard/     Teacher and admin dashboard (React + Vite)
├── backend/
│   ├── api/           FastAPI service, Alembic migrations, tests
│   └── scoring/       Scoring models M1, M2, M3 (FYP-II, built early)
├── database/          PostgreSQL 16 schema, roles, development seed
├── infra/             Docker Compose, Caddy, backup image
├── design/            Brand, design tokens, screen designs, game design and framework data
├── docs/              SRS, MVP, plan, architecture, API spec, security, ethics, testing, research
│   └── university/    FYP-I report diagrams and logical design
├── tools/             Dev and CI scripts, content checks, ML experiments
├── archive/           Read-only history: earlier prototypes, stand-alone game builds, old diagrams
└── .github/           CI/CD workflows, Dependabot, issue and PR templates
```

## Getting started

**You need:** Git, Node.js 24 with pnpm 12, Python 3.13 with [uv](https://docs.astral.sh/uv/), and Docker Desktop. For the phone app, also Android Studio (SDK and emulator) and JDK 17.

> **New computer?** Follow [`NEW_DEVICE_SETUP.md`](docs/project/NEW_DEVICE_SETUP.md): every step, debugging, and the errors we have already solved.

**1. Start the database and the API**

```bash
cd infra/docker && cp .env.example .env && docker compose up -d db api
```

**2. Run the API tests**

```bash
cd backend/api && uv sync && uv run pytest
```

**3. Run the app on an Android emulator or phone**

```bash
cd frontend/mobile && pnpm install && pnpm android
```

`python tools/dev.py` wraps the common tasks (start, migrate, test, lint) in one script.

## Testing and quality

Every pull request runs the `ci` and `security` workflows; both must pass before merging.

| Suite | Result (22 Dec 2026) |
|---|---|
| API (against PostgreSQL 16) | 360 passed |
| Scoring package | 126 passed |
| Mobile app (typecheck, lint, tests) | 0 errors, 332 passed |
| Dashboard (typecheck, tests, build) | 0 errors, 38 passed |
| Documents, content data, design tokens | 0 problems |

Test cases carry IDs from [`TEST_CASES.md`](docs/testing/TEST_CASES.md); results and experiments are recorded in [`EVIDENCE.md`](docs/testing/EVIDENCE.md).

## Documentation

| Topic | Where |
|---|---|
| Requirements (FR and NFR IDs) | [`docs/project/SRS.md`](docs/project/SRS.md) |
| Scope by increment | [`docs/project/MVP.md`](docs/project/MVP.md) |
| Plan and work breakdown | [`docs/project/PLAN.md`](docs/project/PLAN.md) |
| System design, ADRs and RFCs | [`docs/architecture/`](docs/architecture/README.md) |
| API specification (OpenAPI) | [`docs/api/`](docs/api/README.md) |
| Security, privacy and compliance | [`docs/security/`](docs/security/README.md) |
| Ethics, consent forms and pilot protocol | [`docs/ethics/`](docs/ethics/README.md) |
| Scientific basis and validation plan | [`docs/project/SCIENTIFIC_BASIS.md`](docs/project/SCIENTIFIC_BASIS.md) |
| Development log | [`docs/project/DEV_LOG.md`](docs/project/DEV_LOG.md) |
| Design system and screens | [`design/README.md`](design/README.md) |
| Full index of every document | [`docs/README.md`](docs/README.md) |
| Reviewing the project | [`docs/project/AUDIT_GUIDE.md`](docs/project/AUDIT_GUIDE.md) |

## How work flows

1. Pick an issue on the GitHub project board and create a branch (`feat/…`, `fix/…`, `docs/…`).
2. Open a pull request. The `ci` and `security` workflows must pass, and a teammate reviews it.
3. Merge with **Squash and merge** (one commit per pull request, credited to its author). `main` deploys to staging; a `v*` tag deploys to production after approval ([`CI_CD.md`](docs/devops/CI_CD.md)).

The rules for every change are in [`CONTRIBUTING.md`](docs/project/CONTRIBUTING.md). Never commit secrets, real student data or `.env` files; the CI secret scan blocks them.

## Team

| Role | Name |
|---|---|
| Developer | Zahid Bashir |
| Developer | Hamza Butt |
| Developer | Muhammad Daniyal Sarwar |
| Supervisor | Zeeshan Ali |

BS Computer Science, Faculty of Computing, Riphah International University.

## Licence

Copyright © 2026 Hamza Butt, Zahid Bashir and Daniyal Sarwar. **All rights reserved**; see [`LICENSE`](LICENSE). Third-party components keep their own licences, and O*NET-derived data is used under CC BY 4.0 with attribution.
