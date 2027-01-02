# FYP modifications: inspection and impact report

Phase 1 of the January 2027 change request (game controls, class codes, enrolment, digital consent, result
sharing, caching, a core-only variant). Written 1 Jan 2027, before any code changed. What was built and how it
was tested is in [FYP_MODIFICATIONS_REPORT.md](FYP_MODIFICATIONS_REPORT.md).

Checkpoint: branch `main` at `3059a9d`, plus a git bundle outside the repository.

## Baseline (before any change)

| Suite | Result |
|---|---|
| Mobile unit tests | 332 passed |
| Mobile typecheck, lint | clean |
| Dashboard unit tests, typecheck | 38 passed, clean |
| Scoring | 126 passed |
| API (real PostgreSQL 16) | 359 passed, 1 failed: `test_an_adult_with_a_recorded_form_a2_consents_for_themself` uses a fixed birth year, which changed age band when 2027 began. A test bug, not a product bug |

## What exists and what is missing

| Area | Already there | Missing |
|---|---|---|
| Games | Valley Explorer, Apna Mela and Naya Shehar each save after every action, encrypted and per student. The week plan plays a part of each game every week | A Home button in the game, Resume/Restart choice, Skip, per-game progress |
| Progress | Week position on the phone; weeks done on the dashboard | Real per-game progress on the phone and on the server |
| Results | Pearson match (`congruence.py`), rules, top three, Plan B; locked until 4 weeks | A completion check by game, in the app and the API |
| Class code | One code per class, keyed hash only, shown once; rotate; school admin creates classes | View and copy later, on/off switch, teacher access, teacher-made classes, list of who joined |
| Enrolment | Nickname only; birth month and year for age | Name and roll number |
| Consent | Paper slips with claim codes; a family link for students with no class | Requests from the teacher, OTP, statuses, history |
| Notifications | Staff email queue (`email_outbox`) sent by the jobs worker | SMS, email and WhatsApp to parents, delivery status |
| Result sharing | The student makes a family link; `/p/<token>` page | Teacher approval, automatic approval, sending to the parent |
| Caching | None, by choice (counters are in PostgreSQL) | To be measured first |

Reused, not duplicated: `share_link` (tokens, expiry, revoke), `otp_challenge` and `guardian_contact` (in the
schema but unused until now), `consent`, the `/c/` and `/p/` pages, `restricted.py` encryption, the jobs worker.

## Decisions

1. **Progress is measured from each game's own save**, in fixed units: Valley Explorer 9 (8 stops and the
   reflection), Apna Mela 35 (15 stall visits and 20 cards), Naya Shehar every step of weeks 1 to 4. Percent is
   done / total, 100 only when the game is complete.
2. **Skip applies to the whole game.** The week plan then leaves that game out until the student resumes it. A week
   with a skipped game is not complete.
3. **Restart starts a new attempt.** Uploaded answers are append-only, so the server ignores choices and puzzles of
   runs older than the restart instead of deleting them.
4. **The completion gate is on the server too.** Students who finished all four weeks on an older app version have no
   per-game rows; their four completed weeks count as complete, so nobody loses a result.
5. **Names are encrypted** (the same envelope encryption as staff authenticator keys), shown only to the student,
   their school's staff and the verified parent, and never exported for research. Roll numbers are unique per class.
6. **Codes stay hashed for joining**; an encrypted copy is added so staff can view them again. Old `AAA-XXX` codes
   keep working; new ones have 8 characters.
7. **Parent contacts are typed by staff** from the school's records. They are encrypted; the API can write them but
   not read them back (only the last digits), and only the jobs worker can open them to send a message.
8. **Nothing is reported as delivered unless a provider accepted it.** With no provider set up the status is
   `not_configured`.
9. **Cache entries are keyed by a version number that the database raises on every change**, because the API runs two
   worker processes and a plain in-memory cache would go stale.

## Files

- Database: `database/schema.sql`, migration `0019_fyp_modifications.py`.
- API, changed: `admin.py`, `codes.py`, `jobs.py`, `join_rules.py`, `main.py`, `routers/{student_auth,profile,results,
  parent,share_links,school_setup,consent_records}.py`, `parent_page/templates`.
- API, new: `people.py`, `completion.py`, `notify.py`, `releases.py`, `class_cache.py`, `routers/{games,class_hub}.py`.
- Mobile, changed: `game/{weekLoop,progress}.ts`, the three game modules, `app/play.tsx`, Home, joining, profile.
  New: `game/status.ts`, `game/gameApi.ts`, a game menu, game list and completion screen.
- Dashboard, changed: `Pages.tsx`, `SchoolPage.tsx`, `api.ts`, `messages/en.json`. New: `ClassHub.tsx`.
- Docs: OpenAPI, SRS, test cases, privacy, seven diagrams.

## Database and API changes

New columns on `school`, `school_class`, `staff_user`, `student`, `guardian_contact`, `share_link`, `otp_challenge`; new
tables `game_progress`, `consent_request`, `notification`, `notification_channel`, `result_release`. All new columns are
nullable or have a default, so existing rows stay valid. New routes are listed in `docs/api/openapi.yaml`. One breaking
change: `POST /auth/student/join` now needs `name` and `roll_number`.

## Compatibility risks

- Existing students have no name or roll number: lists show their nickname, and staff can add both.
- Classes made before this change have no encrypted code copy: staff see "make a new code".
- The consent forms, privacy policy, ADR-0011 and the school agreement say no name is collected. **They must be
  updated and approved again before real students use this.**

## Testing

Test first at each layer, on a throwaway PostgreSQL container and never the developer's database: API tests against real
PostgreSQL, an upgrade test from 0018 with old rows, mobile unit tests, then a full journey through the running API and
the browser.
