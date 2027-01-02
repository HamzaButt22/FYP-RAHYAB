# Rahyaab documentation

Start here. Current design files live in `design/`. This folder holds the project documents, the pre-development engineering documents, and the research behind them.

The app's interface is English only since 16 Nov 2026 (ADR-0016).

## Folders

This folder holds the documents. The code and infrastructure live next to it at the repository root (see the root `README.md`): `frontend/` (mobile app, dashboard), `backend/` (API, scoring), `database/` (schema), `infra/` (Docker, Kubernetes, backups) and `.github/` (CI/CD).


| Folder | What |
|---|---|
| `project/` | Requirements and product: SRS, **MVP plan**, **edge cases**, **AI build guide**, brief, screen list, **committee Q&A**, brand decisions, store and search plan, contribution rules, review of the earlier prototype |
| `architecture/` | System design (C4, UML, DFD, ERD), the SQL schema, ADRs, RFCs |
| `api/` | OpenAPI 3.1 specification and a readable reference page |
| `devops/` | CI/CD pipeline design; deployment (Docker, staging, production, Kubernetes decision) with templates; repository audit, cleanup and branch plan |
| `university/` | Riphah FYP templates 01, 02, 04 filled in (the `.docx` files stay local; see the README) |
| `security/` | Threat model, compliance mapping, data retention and encryption policy, DPIA |
| `legal/` | Privacy policy and terms of use (drafts for review) |
| `ethics/` | The ethics application package: index and open items (`README.md`), research protocol, consent, assent and permission forms (English; Forms A and B also keep their Urdu versions for parents, ADR-0016) |
| `testing/` | Test strategy and plan; test cases and acceptance criteria; the evidence register (what has been run, with results) |
| `research/` | Research reports and notes; the full-text papers and curriculum documents (PDFs kept locally, indexed in their READMEs) |
| `archive/` | Superseded versions, kept for history |

## Pre-development artifacts

| Artifact | Document |
|---|---|
| **Requirements and scope:** SRS | `project/SRS.md` (v1.5: 115 FRs, 77 NFRs, MoSCoW in §4.2, use cases, RTM) |
| **Planning:** WBS and Gantt chart | `project/PLAN.md` |
| **Scope:** MVP for both semesters | `project/MVP.md` |
| **Scope:** exceptions and edge cases | `project/EDGE_CASES.md` |
| **Technical alignment:** RFCs and ADRs | `architecture/rfc/` (6), `architecture/adr/` (17) |
| **Technical alignment:** API specification | `api/openapi.yaml` (validated), `api/README.md`, `api/api-reference.html` |
| **Infrastructure:** CI/CD pipeline design | `devops/CI_CD.md` |
| **Infrastructure:** deployment, Docker, staging, Kubernetes | `devops/DEPLOYMENT.md`, `infra/docker/` (repository root) |
| **Repository:** audit, cleanup, branches, what to push | `devops/REPOSITORY.md` |
| **Getting started:** tools, monorepo, Sprint 1 issues, status | `project/GETTING_STARTED.md` |
| **Auditing:** what is in the repository, part by part, and how to review it | `project/AUDIT_GUIDE.md` |
| **New computer:** install, run on an emulator or phone, debug, known errors | `project/NEW_DEVICE_SETUP.md` |
| **Security:** threat modelling | `security/SECURITY.md` (STRIDE per component) |
| **Security:** compliance mapping | `security/COMPLIANCE.md` |
| **Security:** data retention and encryption policies | `security/DATA_GOVERNANCE.md` |
| **Security:** Data Protection Impact Assessment | `security/DPIA.md` |
| **Security:** age assurance (the committee's "how do you know the age is right?") | `security/AGE_ASSURANCE.md` |
| **Legal and ethics:** privacy policy, terms, ethics package (protocol and forms) | `legal/`, `ethics/` |
| **Testing:** test strategy and plan | `testing/TEST_STRATEGY.md` (includes load, stress, spike, soak, break-point, monkey and chaos tests) |
| **Testing:** test cases and acceptance criteria | `testing/TEST_CASES.md` (Gherkin + about 300 cases + authorisation matrix); results in `testing/EVIDENCE.md` |
| **Evidence for the committee:** how the app measures and is validated | `project/SCIENTIFIC_BASIS.md` |
| **Design decisions:** why each colour, screen, word, game mechanic and model | `project/DESIGN_RATIONALE.md` |
| **Committee preparation:** CCP, the guide's claims and evidence, FYP-1/FYP-2 checklist, likely questions | `project/COMMITTEE_QA.md` |
| **Independent review:** 366 issues from five reviewers, each checked and resolved | `project/REVIEW_LOG.md` |

## System design

The FYP-I report diagrams are in `university/fyp1-diagrams/` (draw.io + SVG): the module diagram, the activity diagram, the use case diagram, three system sequence diagrams (student, teacher, school admin) and the crow's-foot ERD. Seven diagrams from January 2027 show enrolment, the game lifecycle, consent, result sharing, the new tables and the cache (explained in `university/fyp1-diagrams/README.md`). How progress is counted: `game/PROGRESS.md`. The class-list cache: `architecture/CACHING.md`. Messages to parents: `devops/NOTIFICATIONS.md`. What each class is shown: `CLASS_WISE_RECOMMENDATIONS.md`. How the January 2027 work was merged and tested: `project/INTEGRATION_REPORT_2027.md`. The logical design is `university/RahYaab - Logical Design.docx`. The earlier PlantUML set (35 diagrams, formerly `architecture/diagrams/`) and the Gantt chart were archived on 22 Dec 2026 in `archive/diagrams-plantuml/`. The written walkthrough is `architecture/SYSTEM_DESIGN.md`.

## Which document answers what

| Question | Read |
|---|---|
| What is the game, and how does it measure students? | `design/game/GAME_DESIGN.md` (final, v3) |
| Which frameworks, pairs, streams and gates, as data? | `design/game/frameworks/` |
| What does the app look like? Logo, mascot, colours | `design/README.md`, `design/APPROVED.md`, `design/brand/BRAND_GUIDELINES.md` |
| The app screens (light, dark, Figma, PNG) | `design/screens/README.md` |
| Accessibility and accommodations | `design/specs/accessibility.md` |
| What exactly must the system do? | `project/SRS.md` |
| What do we build, and in which semester? | `project/MVP.md` |
| What about unusual students (re-taking class 9, late or older learners, O/A Level, DAE)? | `project/EDGE_CASES.md` |
| How do forms guide users when they make mistakes? | `design/specs/forms-and-errors.md` |
| How do we build it with AI assistants? | `project/BUILD_GUIDE.md` (including the AI stack: primary coding agent, Gemini Pro, local Qwen3-32B) |
| How do we start development? | `project/GETTING_STARTED.md` |
| How do I set up my laptop and run the app? | `project/NEW_DEVICE_SETUP.md` |
| Which branches and folders do we keep or remove? | `devops/REPOSITORY.md` |
| How do we prove the results are valid? | `project/SCIENTIFIC_BASIS.md` |
| Why was each design choice made? | `project/DESIGN_RATIONALE.md` |
| How is it built? | `architecture/SYSTEM_DESIGN.md` |
| Why was it built this way? | `architecture/adr/README.md` |
| What does the API look like? | `api/openapi.yaml` |
| How is it secured, and what laws apply? | `security/SECURITY.md`, `security/COMPLIANCE.md`, `security/DATA_GOVERNANCE.md` |
| How is it tested? | `testing/TEST_STRATEGY.md`, `testing/TEST_CASES.md` |
| How does code ship? | `devops/CI_CD.md`, `project/CONTRIBUTING.md` |
| Play Store listing, website SEO and AI search | `project/STORE_AND_SEARCH.md` |
| One-page project summary | `project/PROJECT_BRIEF.md` |
| Every screen, by role | `project/SCREENS.md` (the screen list is still valid; the visuals are superseded by `design/`) |
| How the brand was chosen | `project/BRAND_DECISIONS.md` |
| Review of the earlier prototype and plan (archived) | `../archive/reviews/FYP_REVIEW.md` |

## Research

| Folder | What |
|---|---|
| `research/reports/` | Three full reports: career-guidance games for Pakistan, the literature review, and teen needs and app design |
| `research/notes/Career guidance games app Pakistan/` | Assessment frameworks, competitors, game-based assessment, stream mapping, tech stack and privacy |
| `research/notes/Career guidance games literature review/` | Measurement validity, guidance interventions, Pakistan and South Asia studies, recommender systems, serious games |
| `research/notes/Teen career app needs and design/` | Student, parent, counsellor and school needs; mobile context and NFRs; accessibility and colour; competitor features; teen games |
| `research/notes/Design round 2/` | App UI patterns, colour and logo research, game design research |
| `research/notes/Full-text papers/` | Notes from the full-text papers and the claim-verification log (corrections to earlier citations) |
| `research/notes/virtual-labs.md` | Research behind the Skill Labs and the Electronics bench |
| `research/papers/` | The 12 full-text papers (PDFs local only) with full citations |
| `research/curriculum/` | Punjab scheme of studies and the class 9–10 syllabus (PDFs local only) |

## Archive

`archive/` holds superseded versions: game design v1, the Fern design system, and early app and SRS drafts. They are kept only for history.

The old draw.io diagrams of the Big Five design are in `archive/system-design-drawio/` (moved on 9 Nov 2026). The PlantUML set is in `archive/diagrams-plantuml/` (moved on 22 Dec 2026). Both are superseded by `university/fyp1-diagrams/`.

## Status

What was built and when is in `project/DEV_LOG.md` (updated weekly); what has been tested, with results, is in `testing/EVIDENCE.md`. The history of the documents up to development is in `../archive/project-summary/README.md` (archived).

