# Rahyaab: App and Game Development Summary

**Purpose.** Source material for the FYP-I report (submission Tuesday 15 December 2026). It describes what is
**built** in the repository on branch `chore/tidy-up-and-evidence`, how it fits together, and how it is tested.
Every claim points to the code or document that backs it.

**How to read it.** Each part separates three states:

- **Built:** code that exists and runs.
- **Tested:** covered by automated tests, which section 10 counts.
- **Planned:** designed but not built yet, or waiting for pilot data.

Nothing here has been tried with real students yet. The validation pilot is planned for 5 April – 14 May
2027 (`docs/project/MVP.md` §3).

**Sources of truth.** The other project documents hold the full detail; this summary does not replace them:

| Topic | Document |
|---|---|
| Requirements | `docs/project/SRS.md` (FR-/NFR- IDs) |
| Scope | `docs/project/MVP.md` |
| API | `docs/api/openapi.yaml` |
| Database | `database/schema.sql` and `backend/api/migrations/` |
| Decisions | `docs/architecture/adr/` (ADR-0001 to ADR-0017) and `docs/architecture/rfc/` (RFC-0001 to RFC-0006) |
| Science | `docs/project/SCIENTIFIC_BASIS.md` |
| Tests | `docs/testing/TEST_CASES.md` (TC- IDs) and `docs/testing/EVIDENCE.md` |

---

## 1. System at a glance

Rahyaab helps Pakistani students in classes 8–12 choose a study path, such as a Matric group, an Intermediate
stream or a university field. Students play story games on a phone. The games record their **choices** and
**puzzle answers**, the server turns these into interest and ability estimates, and the app shows the **top 3
paths** with reasons, a Plan B and the "doors" each path keeps open.

```
 Student phone (Expo app)              Server (Docker Compose, self-hosted)          Staff browser
 ┌──────────────────────────┐  HTTPS   ┌──────────────────────────────────┐  HTTPS  ┌──────────────────┐
 │ Onboarding, 3 games,     │ ───────► │ Caddy (TLS, CSP)                  │ ◄────── │ Teacher / admin  │
 │ Skill Labs, results,     │  events  │ FastAPI API ── scoring (Python)   │         │ dashboard (Vite) │
 │ encrypted offline outbox │ ◄─────── │ jobs worker (mail, retention)     │         └──────────────────┘
 └──────────────────────────┘ results  │ PostgreSQL (append-only events)   │ ◄────── Parent web page
                                       └──────────────────────────────────┘         (server-rendered)
```

| Part | Technology | Where |
|---|---|---|
| Student app | Expo SDK 58, React Native 0.88, React 19.3, Expo Router, TypeScript | `frontend/mobile/` |
| Games | Native React Native screens inside the app (ADR-0002); `react-native-svg`, Reanimated 4; Ink stories via `inkjs` (ADR-0009) | `frontend/mobile/src/game/` |
| API | Python 3.12+, FastAPI, Pydantic 2, SQLAlchemy 2, psycopg 3, Alembic | `backend/api/` |
| Scoring | Python package, used by the API (ADR-0004) | `backend/scoring/` |
| Database | PostgreSQL; 18 Alembic migrations on top of `database/schema.sql` | `database/`, `backend/api/migrations/` |
| Dashboard | React 19, Vite 8, TypeScript; no UI framework | `frontend/dashboard/` |
| Hosting | Docker Compose; Caddy as the HTTPS front door (ADR-0003) | `infra/docker/` |
| Browser tests | Playwright | `frontend/e2e/` |

**Architecture decisions that shape everything else:**

- **One app (ADR-0002).** The games run as native screens in the same Expo app, not as web views or separate apps.
- **Scoring on the server (ADR-0004, ADR-0005).** Raw events are stored once and never changed. Results are
  derived from them, with each result labelled by the model version that made it.
- **Offline first (ADR-0010).** The phone stores events in an encrypted SQLite outbox and sends them when it
  is online.
- **Pseudonymous identity (ADR-0011).** A student is a nickname plus a device-bound token. There are no
  names, phone numbers or emails for students.
- **No third-party SDK sees student data (ADR-0007).** There is no analytics, crash or advertising SDK.
- **A modular monolith (ADR-0012).** The API is one deployable service with clear internal modules.
- **English-only interface (ADR-0016).** All text lives in string tables at about Grade 6 reading level.

---

## 2. Student mobile app (Expo SDK 58)

### 2.1 Structure

- **Routes.** Expo Router file routes live in `frontend/mobile/src/app/`. Non-route code (components, game
  modules, API clients, state) sits beside them in `src/`.
- **Tabs.** Home, Explore, Family and You, in `src/app/(tabs)/`.
- **Onboarding.** Welcome, join, age stop and relink, in `src/app/(onboarding)/`.
- **Other screens:**
  - the week loop: `week/[n]`, the play host `play.tsx` and the diary `week/[n]/diary.tsx`;
  - Hudhud's letter: `letter.tsx`;
  - results: `results.tsx`;
  - paths and careers: `stream/[id]`, `career/[code]`;
  - courses and checks: `my-courses.tsx`, `check/[topic]`;
  - Skill Labs: `labs/`;
  - profile and family: `profile.tsx`, `profiles.tsx` (several students on one phone), `consent.tsx`.
- **Accounts on the phone.** Several students can share one phone. Each has a nickname and a 4-digit PIN
  (`src/app/profiles.tsx`, `src/components/PinPad.tsx`).
- **Design.** Colours, spacing and type come from `design/tokens/theme.ts`, with light, dark and
  high-contrast themes. The screens follow `design/screens/*.html`.
- **Text and reading.** All strings live in `src/i18n/locales/en.json`. Read-aloud (FR-96) uses
  `expo-speech`.

### 2.2 The week loop

The app runs a four-week programme. The **practice week** opens with Hudhud, the hoopoe messenger, who brings
a letter that becomes easier to read as the student plays. That is the hook in `week/[n]/diary.tsx` and
`letter.tsx`.

Each week has a **plan of steps** (`src/game/samplePlan.ts`, contract RFC-0005). Each step names a game module
and how far to play:

- `{ stopAfterLevel: n }` for Valley Explorer;
- `{ untilDay: n }` for Apna Mela;
- `{ week: n }` for Naya Shehar;
- an Ink scene for the stories.

The host (`play.tsx`) saves progress after every step, so a student can stop at any time and carry on later.

### 2.3 Results on the phone

- **Loading.** `results.tsx` asks the API to compute a result and shows a spinner while it waits
  (`src/components/LoadingNote.tsx`).
- **First view.** The first time, the **Blueprint slides** walk the student through their interest types,
  strengths and top 3 paths.
- **Path cards.** After that, Results opens straight on the path cards. Each card shows:
  - the fit band;
  - "why" reasons, with an evidence view behind each one;
  - a Plan B;
  - the doors the path keeps open, open or closed.
- **Offline.** Course suggestions (FR-110) are ranked on the phone from the newest result, so they work
  offline too.

### 2.4 Loading and waiting states (checked 13 Dec 2026)

Every screen that waits for the network shows a spinner with a short line of text:

- **`LoadingNote`** is a small spinner, read once by screen readers. It is used on Results, Profile and the
  Family tab.
- **`Button busy`** shows a spinner inside the button and blocks a second press. It is used for:
  - sending and checking the family link;
  - making a family link;
  - joining a class;
  - relinking;
  - the slip-code claim;
  - signing in to a profile.
- **Skill Labs and course lists** read from the phone's own storage first, so they show content at once and
  need no spinner.
- **Dashboard.** Every page loads through one helper (`frontend/dashboard/src/load.tsx`). It shows a spinner
  that stops moving when the browser asks for reduced motion.

### 2.5 Hudhud, the mascot

Hudhud is a single transparent PNG at 1×, 2× and 3× sizes, in a light and a dark version
(`frontend/mobile/assets/brand/hudhud-messenger*.png`). It appears on:

- the Welcome screen;
- the letter (story) screen;
- the diary screen;
- the age stop and relink screens;
- empty states (`EmptyState.tsx`);
- help cards (`HelpCard.tsx`);
- the game banners.

Every screen draws it with `resizeMode="contain"`, so it never stretches. The final visual check (screens 01–44)
shows it rendering cleanly in light and dark.

---

## 3. The three stealth-assessment games

**What "stealth assessment" means here.** Students play a story; they do not fill in a test. Following
Evidence-Centred Design (`docs/project/SCIENTIFIC_BASIS.md` §2), each game moment is written to give evidence
of one thing: an interest type (RIASEC), an ability, or a work value.

**What leaves the phone.** Each game records its own detailed events. A small **bridge** turns only the agreed
evidence into the app's event envelope (`src/game/*Bridge.ts`, RFC-0005, RFC-0002). Everything else stays on
the phone. The bridges are pure TypeScript and have their own unit tests.

| | **G1 Valley Explorer** | **G2 Apna Mela** | **G3 Naya Shehar** |
|---|---|---|---|
| Story | A walk through a valley: roads, workshops, puzzles and a park day, with a journal | Five festival days: choose stalls and answer "What would you do?" cards | Rebuild a flood-hit town over a prologue and four weeks |
| Orientation | Landscape | Landscape | Portrait |
| Interest evidence | Road, bench and park-task choices, park roles → `choice_made` | Stall chosen and "What would you do?" answer → `choice_made` | 30 forced choices (all 15 RIASEC pairs, twice), a week planner (top 3 of 6) → `plan_committed`, "How was that?" taps → `reaction` |
| Ability evidence | Four puzzle levels → `task_item_presented` / `task_result` / `task_action` | None | Puzzles in six families (spatial, abstract, numerical, logic, planning, verbal) → `task_result` |
| Kept on the phone | Big Five journal answers (deleted when the journey ends) | Hearts ratings, Big Five "how" cards, diary answers (off in the app) | Avatar, settings |
| Code | `src/game/valley/`, `modules/valleyExplorer.tsx`, `valleyBridge.ts` | `src/game/mela/`, `modules/melaGame.tsx`, `melaBridge.ts` | `src/game/shehar/`, `modules/nayaShehar.tsx`, `sheharBridge.ts` |

**Shared game rules:**

- **No timers.** Reaction time is never scored, because phones differ by 50–200 ms (SCIENTIFIC_BASIS §4.2).
- **First attempt counts.** Only the first attempt at a puzzle is scored.
- **Adaptive difficulty.** A staircase over 4 levels adjusts puzzle difficulty.
- **Saving.** Each game saves after every action, encrypted and per student. A student can leave in the middle
  of a week and carry on later.
- **One results screen.** The app shows results, not the games: each game's own results, join and "start over"
  screens are switched off inside the app.
- **Developer game lab.** `src/app/game-lab.tsx` plays any module as a practice run with uploading off. Its
  route is locked to developer builds (`Stack.Protected guard={__DEV__}` in `src/app/_layout.tsx`, NFR-66).

**Fixes recaptured on 13 Dec 2026** (screens 42–44 of `review/final-visual-check`):

- Valley Explorer's header is no longer drawn under the status bar.
- Valley Explorer's hold hint no longer covers the picture card.
- Apna Mela's diary answer circles now fit in landscape.
- Naya Shehar's number box now shows "15 chairs" after Check.

---

## 4. Practical Skill Labs

The labs give **practical evidence** (FR-113). They never change path scores; they sit beside the results.

- **Lab list** (`src/app/labs/`):
  - Algebra Scale, Bug Hunter, Chem Balance;
  - Dispatch Memory, Family Talk, Logic Grid;
  - Mindset Lab, Spatial Net, Triage;
  - the **Electronics bench**.
- **Electronics bench** (`labs/circuits/`). Lab sheets open a landscape bench with its own box of parts. The
  student builds the circuit, and a solver checks it (`src/workbench/sim/`).
- **Ustad Tariq's Circuit Guide.** A mentor character explains the next step and what went wrong, for example
  a missing resistor. It works from the solver's result, not from fixed text (TC-BENCH-15).
- **Saving.** Progress stays on the phone (`LabStore`).
- **On/off switch.** The labs sit behind `EXPO_PUBLIC_SKILL_LABS` (`src/labs/flag.ts`, AUDIT-1-013).
  - **Local development (since 13 Dec 2026).** `frontend/mobile/.env`, which git ignores, sets it to `true`,
    so the labs and the bench appear whenever Expo starts. `frontend/mobile/.env.example` documents the
    setting.
  - **Pilot builds.** These leave it off until the labs are finished.

---

## 5. Onboarding: two tracks

### 5.1 School track: class code and paper consent slip (FR-03, FR-05, FR-100)

1. **Join.** The teacher gives a **class code**. The student enters it and chooses a nickname
   (`(onboarding)/join.tsx`).
   - The nickname rules (`src/join/rules.ts`) block real names, phone numbers and emails (TC-VAL-05).
   - Nothing that identifies the student is asked for (TC-ONB-02).
2. **Age.** The student gives an age band.
   - **Under 13:** a neutral stop screen, and nothing is stored (FR-100).
   - **13–17:** parental consent is needed.
   - **18 and over:** the student consents for themselves.
3. **Consent slip.** The school prints a numbered **paper consent form** for each student from the dashboard
   (`#/forms`): Form A for a parent, Form C for an adult student. The parent forms keep an Urdu version
   (ADR-0016).
4. **Slip code.** The parent signs, and the student types the **slip code** printed on the form into the app
   (`consent.tsx`). Until then, results stay on the phone.

### 5.2 Individual track: self-sign-up and the family link (FR-03 individual, RFC-0004)

1. **Sign-up.** A student without a class signs up alone with a nickname. This is behind the
   `INDIVIDUAL_SIGNUP` switch: on in local Docker (`infra/docker/.env`), off in production until approved.
2. **Family link.** The app makes a **family link** (`share/shareApi.ts`), and the student sends it to a
   parent.
3. **Parent consent.** The parent opens a **server-rendered web page** (ADR-0008), reads what is collected and
   gives consent. The page needs no app and no account.
4. **Waiting banner.** While consent is waiting, the Home banner offers **"Send your family link"**
   (TC-IND-06), not the school track's "Enter the slip code".

Both tracks end in the same consent record, so the rest of the app does not depend on how the student joined.

---

## 6. Backend: FastAPI and PostgreSQL

### 6.1 API (`backend/api/src/rahyaab_api/`)

**Routers** (all under `/v1`, documented in `docs/api/openapi.yaml`):

| Router | What it does |
|---|---|
| `student_auth` | Join with a code or individually, device keys, token refresh, relink |
| `consents`, `consent_records` | Slip codes, family-link consent, consent history |
| `events` | Batched event upload from the outbox; validated against the registered items |
| `results` | Compute and fetch a result; the "why" evidence |
| `profile` | Class, board, group and "my situation" (FR-101, FR-104) |
| `share_links`, `parent` | Family links and the parent web page |
| `courses`, `school_courses` | Course list, My courses, school-added courses (FR-109–FR-111, FR-115) |
| `staff_auth` | Staff sign-in with password and authenticator code, password reset |
| `dashboard`, `school_setup` | Teacher classes, rosters and summaries; school admin staff, classes and codes |
| `research` | Researcher panel labels (counsellor panel) |
| `health` | Liveness and feature flags |

**Errors.** Every error is RFC 9457 `problem+json`:

- A stable `code`, plus `errors[]` with `field`, `code` and `message_key`.
- The submitted value is never echoed back (NFR-74).
- The clients show their own text for each key (FR-102).

**Background work.** A `jobs` worker (`jobs.py`):

- sends the queued staff emails;
- deletes expired rate-limit, session and link rows;
- applies the retention rules (FR-05).

### 6.2 Scoring (`backend/scoring/src/rahyaab_scoring/`)

| Model | Method | State |
|---|---|---|
| **M1 Interests** | Thurstonian IRT on the forced choices. The "how was that?" taps add a graded response model. MAP estimates with Laplace standard errors (TIRT-MAP). Win counts (`m1-counts`) are the fallback. | Built; **live since 13 Dec 2026** (migration 0018, TC-SCORE-28). Parameters come from simulation on 145,828 open RIASEC responses; **provisional until the pilot recalibration** |
| **M2 Abilities** | Rasch EAP per puzzle family, using nominal difficulties | Built, interim; Rasch/2PL calibration waits for pilot data |
| **Values** | The six O*NET work values from dilemmas; a value is named only if it was picked every time (FR-92) | Built; used in explanations only |
| **M3 Ranking** | `fit = 0.55 × interest match + 0.35 × ability support + 0.10 × marks support`. Interest match is `(r + 1) / 2`, where `r` is the Pearson correlation with the path's O*NET profile. The eligibility rules decide which doors stay open, and Plan B and the fit check (FR-99) are added. | Built; the weights are provisional |

Each result records the model version that made it (`model_version` table, ADR-0005), so a result can always be
traced and recomputed.

### 6.3 Database (`database/schema.sql` + `backend/api/migrations/versions/0001–0018`)

| Area | Tables |
|---|---|
| Schools and classes | `school`, `school_class`, `licence`, `school_file` |
| Students (pseudonymous) | `student`, `device`, `blocked_device`, `refresh_token`, `relink_code` |
| Consent | `consent`, `consent_slip`, `guardian_contact`, `share_link` |
| Content | `content_pack`, `item`, `stream`, `career`, `stream_career`, `eligibility_rule` |
| Play and evidence | `sitting`, `game_run`, `raw_event` (partitioned, append-only), `quarantine` |
| Results | `model_version`, `trait_estimate`, `recommendation`, `saved_item`, `panel_label` |
| Courses | `student_course`, `school_course` |
| Staff | `staff_user`, `staff_class`, `staff_session`, `otp_challenge`, `password_reset`, `note`, `flag` |
| Operations and audit | `audit_log`, `email_outbox`, `rate_limit`, `research_demographics` |

**Database roles.** Each service connects as its own least-privilege role, defined in `database/schema.sql`:
`api_rw` for the API, `jobs` for the worker, `research_ro` for research reads and `guardian_rw` for the
guardian-contact module. Staff can see only their own school's data; the API enforces this (ADR-0017).

---

## 7. Teacher and admin dashboard (`frontend/dashboard/`)

**Pages** (the address picks the page, so the browser's Back button works):

| Page | Who | What |
|---|---|---|
| Sign-in, two-step, reset | All staff | Email and password, then a 6-digit authenticator code (FR-71); enumeration-safe password reset (FR-106) |
| `#/classes`, `#/class/<id>`, `#/student/<id>` | Teachers, counsellors | Classes, the class roster with progress, and a student summary (D-02 to D-04) |
| `#/forms` | School admins | Print the paper consent forms and record the slips |
| `#/school` | School admins | Invite staff, assign classes, make class codes (D-09) |
| `#/plan` | School admins | The school's licence and plan (D-13) |
| `#/courses` | School admins | Up to 50 school courses (FR-115) |
| `#/research`, `#/panel` | Researchers | Panel labels and research views, behind research consent |

**Behaviour:**

- **Strings.** All text lives in `src/messages/en.json`.
- **Loading.** Every page loads through one helper with a spinner and a clear error message. A teacher who
  opens an admin-only page sees "This page is for school admins only." (TC-DASH-15).
- **Emails (13 Dec 2026).** Sign-in, reset and invite forms use the same strict email rule as the API
  (section 8.2).
- **No inline code.** The build emits no inline scripts or styles, so the strict Content-Security-Policy in
  `infra/docker/Caddyfile` works without exceptions.

---

## 8. Security and privacy controls

### 8.1 Privacy by design

**Students:**

- **Minimal data.** A nickname only: no name, phone, email, CNIC or B-Form (FR-03, NFR-44).
  - Nicknames that look like names, phone numbers or emails are blocked.
  - Real names were considered and rejected on 6 Dec 2026.
- **Consent first.** No results leave the phone without consent:
  - a parent's consent for ages 13–17, by paper slip or family link;
  - the student's own consent at 18 and over;
  - nothing at all is stored for under-13s (FR-100).

**Data handling:**

- **No third-party SDKs (ADR-0007).** No analytics, crash reporting or advertising SDK receives student data.
- **Retention.** Unstarted and abandoned records are deleted on schedule (FR-05, `jobs.py`).
- **Research separation.** The Apna Mela Big Five scorer (`src/game/mela/logic/bigfive.ts`) is not wired
  into the app. Big Five answers are never sent and never used for career ideas.

### 8.2 Security controls

**Staff sign-in:**

- **Passwords.** Argon2 hashing, at least 12 characters, and a common-password list.
- **Two-step sign-in.** An authenticator code (TOTP) is required for every staff member. The secret is stored
  envelope-encrypted under a master key file.
- **Admins never see passwords.** A new account has no usable password until its owner opens the emailed
  invite (TC-SEC-23).
- **Password reset.** Enumeration-safe: the same answer whether or not the email exists (TC-SEC-10). The token
  is single-use, lasts 30 minutes and is stored as a hash (FR-106).

**Email validation (13 Dec 2026, TC-VAL-11/12).** One rule, `rahyaab_api/emails.py`, mirrored in the dashboard.
Staff sign-in, password reset, school-admin invites and the admin command all use it.

| Refused | Code |
|---|---|
| Spaces before or after | `422` `spaces` (the dashboard trims them before sending) |
| Double dots, a dot at either end of the name | `422` `format` |
| A domain part that starts or ends with a hyphen | `422` `format` |
| No real top-level domain (`user@localhost`), an IP address, a one-letter or numbers-only ending | `422` `format` |
| Invites only: well-known throwaway inboxes (e.g. mailinator.com) | `422` `disposable` |

Sign-in and reset never say whether an address is allowed. The throwaway list is short on purpose; it is not a
complete blocklist.

**Sessions:**

- **Cookie.** An `__Host-` cookie that is `Secure`, `HttpOnly` and `SameSite=Strict`, which the page script
  never sees (TC-DASH-13).
- **CSRF token** on every change.
- **Strict CORS allowlist** (NFR-77).

**Students' devices:**

- **Device-bound tokens.** Tokens are tied to a device key (ADR-0011).
- **Encrypted storage.** The outbox and game saves are encrypted on the phone (ADR-0010).
- **Certificates.** The system's trusted certificate authorities only; no certificate pinning (ADR-0013).

**Limits and logs:**

- **Rate limits** apply to joins, sign-in, reset and links; `429` responses carry the wait time.
- **Audit log.** Every staff change is written to `audit_log`.

**Release safety:**

- **Production settings.** Outside development the API refuses to start without https addresses for CORS,
  the dashboard and parent links (`settings.py validate_for_runtime`).
- **Developer addresses.** `localhost` defaults are used only in development:
  - the mobile app uses its localhost default only in developer builds (`__DEV__`) and needs
    `EXPO_PUBLIC_API_URL` for release builds;
  - the dashboard's Docker build always sets `VITE_API_URL`.
- **No test logins, backdoors or debug routes** in release builds (NFR-66). The game lab is developer-only.

**Browser page:** a strict Content-Security-Policy (`script-src 'self'`, `frame-ancestors 'none'`).

### 8.3 Code health sweep (13 Dec 2026)

**Removed:**

- **Dead files.** Five files nothing imported:
  - the "coming soon" `Placeholder` tab;
  - Naya Shehar's unused `Controls` and `recap`;
  - Valley Explorer's unused `JobPanel` and `ValleyArt`.
- **Unused string.** The `common.comingSoon` string they used.
- **Unused imports.** 24 `React` imports the new JSX setup no longer needs.
- **Unused variable.** One unused loop variable in a lab.

**Checks after the sweep:**

- The mobile app and the dashboard typecheck with `--noUnusedLocals --noUnusedParameters`, with no findings.
- `ruff` finds no unused imports or variables in the API.
- No top-level API function is left uncalled.

**Kept on purpose:** two files that no app code imports, both research or testing tools rather than app
code. Unused files are not included in the app build.

- the Big Five research scorer (research use only, never sent);
- Valley Explorer's scripted test players (`src/game/valley/testing/bots.ts`).

---

## 9. Development workflow

| Command | What it does |
|---|---|
| `python tools/dev.py up` | Starts PostgreSQL, the API and the jobs worker in Docker |
| `python tools/dev.py check` | Runs lint, typecheck and every test suite |
| `npx expo start` in `frontend/mobile` | Starts the app with Skill Labs on (from `.env`) |
| `adb reverse tcp:8000 tcp:8000` | Lets the emulator or a USB phone reach the local API |

- **Continuous integration.** `.github/workflows/ci.yml` repeats the checks on every push.
- **Test names.** Tests carry their TC- ID from `docs/testing/TEST_CASES.md`.
- **Visual evidence.** The final visual check is a PDF of 62 pages: 57 emulator and browser screenshots, plus
  an anomaly list that says what is fixed and what is still open.

---

## 10. Test evidence (13 Dec 2026, `python tools/dev.py check`)

| Suite | Tool | Result |
|---|---|---|
| Mobile app | `node --test` | 332 passed, 0 failed |
| API (with the local PostgreSQL) | pytest | 360 passed |
| Scoring | pytest | 126 passed |
| Dashboard | Vitest | 38 passed (4 files) |
| Browser end-to-end | Playwright | 14 passed |
| Docs audit | `tools/` | 0 problems |
| Lint and typecheck | ruff, mypy, tsc, ESLint | clean |

---

## 11. Honest limits (for the report's "limitations" section)

**Validity:**

- **No pilot yet.** All scoring models are **provisional** until the pilot (April–May 2027) gives data for
  recalibration. The M1 parameters come from simulation, not from Pakistani students.
- **Small value evidence.** Work values have too few picks for numbers, so they appear only as words.

**Unfinished features:**

- **Skill Labs** are not finished and stay off in pilot builds.
- **Individual sign-up** is built but off in production until it is approved.
- **Stream analytics.** The dashboard has no stream analytics screen; screen 37 of the visual check is missing
  for this reason.

**Known layout issue:**

- Apna Mela's "Tap anywhere to continue" hint sits on the Android gesture bar in landscape.

**Not built yet:**

- **Production email.** It needs an SMTP account set in `SMTP_URL`; locally, emails are only logged.
- **Store billing.** Individual subscriptions (FR-108) are post-MVP.
