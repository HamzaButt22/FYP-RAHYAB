# Audit guide: what is in this repository and how to review it

For teammates, the supervisor, and any AI assistant asked to review Rahyaab. Each part below can be shared and audited on its own. Counts are from 11 Dec 2026.

> **Never share or upload:** `.env` files, `infra/docker/.env`, the university `.docx` files (they hold phone numbers), the `review/` folder, or any real student, parent or teacher data. All of these are git-ignored. Everything else in the repository uses made-up data only.

## 1. The parts

| # | Part | Where | Size | What an auditor checks |
|---|---|---|---|---|
| 1 | **Requirements and scope** | `docs/project/SRS.md` (115 FRs, 77 NFRs), `MVP.md`, `EDGE_CASES.md`, `PROJECT_BRIEF.md`, `SCREENS.md` | 6 files | Complete, testable, no contradictions; every FR has a test case |
| 2 | **Science and evaluation** | `docs/project/SCIENTIFIC_BASIS.md`, `COMMITTEE_QA.md`, `docs/testing/EVIDENCE.md` | 3 files | Claims match the evidence; nothing planned is described as done |
| 3 | **Research** | `docs/research/` (4 reports, notes, paper notes, claim checks); PDFs in `papers/` and `curriculum/` are local only | 28 text files | Citations correct; the numbers quoted match the papers |
| 4 | **Architecture** | `docs/architecture/` (system design, 17 ADRs, 6 RFCs, 34 PlantUML diagrams: C4, UML, DFD, ERD, DevOps, with PNG/SVG exports) | 135 files | Decisions justified; diagrams match the code |
| 5 | **Database** | `database/schema.sql`, `database/README.md`, `Rahyaab-Database-Explained.pdf`, `backend/api/migrations/` (17) | — | Schema matches the migrations; privacy of minors' data |
| 6 | **API contract** | `docs/api/openapi.yaml`, `api-reference.html` | 3 files | Every route in the code is in the spec, and the reverse |
| 7 | **Security, privacy, ethics, legal** | `docs/security/` (DPIA, age assurance, data governance, compliance), `docs/ethics/` (protocol, consent forms, teacher guide), `docs/legal/` (privacy policy, terms) | 13 files | Consent before any data leaves the phone; data kept to a minimum; deletion works |
| 8 | **Testing** | `docs/testing/TEST_STRATEGY.md`, `TEST_CASES.md` (230 cases), `EVIDENCE.md` | 3 files | Each test case has a test with its `TC-` ID; results are current |
| 9 | **Design** | `design/` (brand and logo, tokens, 54 screen designs in light and dark, specs, Figma copies, game design, framework JSON, original game design documents in `game/sources/`) | about 420 files | Accessibility (contrast, touch size, labels); screens match the app |
| 10 | **Phone app** | `frontend/mobile/src/` (Expo SDK 58, TypeScript) | 405 files, about 46,000 lines | Bugs, offline behaviour, accessibility labels, no hard-coded colours, text in `en.json` |
| 11 | **API** | `backend/api/src/` (FastAPI) and `backend/api/tests/` | 34 + 31 files, about 13,800 lines | Validation on the server, problem+json errors, authorisation, rate limits |
| 12 | **Scoring** | `backend/scoring/` (interests M1, abilities M2, ranking M3) | 13 files, about 1,800 lines | Maths right; Python and phone copies agree (golden profiles) |
| 13 | **Dashboard** | `frontend/dashboard/src/` (React + Vite) | 17 files, about 3,200 lines | Roles see only their own classes |
| 14 | **Browser tests** | `frontend/e2e/` (Playwright, 14 tests) | 5 files | Cover the parent page, family OK page and dashboard |
| 15 | **Scripts and data checks** | `tools/` (dev commands, docs audit, data checks, O\*NET profiles, seed scripts) | 10 files, about 1,900 lines | Run on Windows; no real data; checks catch what they claim |
| 16 | **Infrastructure** | `infra/` (Docker Compose, Kubernetes, backup), `.github/workflows/` (CI, gitleaks, CodeQL, Dependabot) | 14 + workflows | Secrets not in files; backups encrypted |
| 17 | **Project management** | `docs/project/PLAN.md`, `DEV_LOG.md`, `REVIEW_LOG.md`, `GETTING_STARTED.md`, `CONTRIBUTING.md`, `docs/devops/REPOSITORY.md` | 6 files | Progress log matches the Git history |
| 18 | **Archive (read-only)** | `archive/` (stand-alone games G1–G4, earlier prototypes, Big Five demo, RIASEC browser game, draw.io and PlantUML diagrams, the draft Kubernetes manifests), `archive/docs-v0/` (old design versions); see `archive/README.md` | — | Not audited; kept as history. Never give a prototype build to students |

## 2. Sharing with an AI assistant

Share one part at a time, with `README.md`, `docs/README.md` and this file, so the assistant knows the context. Good questions per part:
- "Find contradictions between `SRS.md` and `MVP.md`."
- "List the routes in `backend/api/src/rahyaab_api/routers/` that are missing from `docs/api/openapi.yaml`."
- "Check every number in `EVIDENCE.md` against the test files."
- "Review `frontend/mobile/src/workbench/` for bugs and missing accessibility labels."

Treat its findings as suggestions: check each one against the code before changing anything. Do not let it rewrite large documents.

## 3. Checks anyone can run

```
python tools/dev.py check        # lint, types and tests that work offline
python tools/dev.py test         # API (with the local database), scoring, dashboard
python tools/docs_audit.py       # broken links, undefined FR/NFR/TC/ADR/RFC/screen IDs
cd frontend/mobile; npm test; npx tsc --noEmit; npx expo lint
```

Results from 11 Dec 2026 are in [`../testing/EVIDENCE.md`](../testing/EVIDENCE.md).

## 4. Known gaps

- V1 feasibility simulation not run yet (`SCIENTIFIC_BASIS.md` §5).
- Electronics bench stages C and D are not built, and it has no screen design or SRS, RFC or SCREENS entry yet.
- Courses from your school (FR-115) and individual sign-up need the supervisor's OK.
- 13 topics in `concepts.json` are not yet checked against the board syllabus.
- The research notes on virtual labs come from abstracts only (`docs/research/notes/virtual-labs.md`).
