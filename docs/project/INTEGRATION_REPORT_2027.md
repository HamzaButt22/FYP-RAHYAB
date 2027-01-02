# Integration report, January 2027

2 January 2027. How the January 2027 work (class-wise guidance, names and parent consent, game progress, class pages) was joined with the original system, what was kept, and what was tested. Design: [ADR-0019](../architecture/adr/ADR-0019-show-class-stages-around-the-original-recommender-and-ask-parents-by-email.md) and [CLASS_WISE_RECOMMENDATIONS.md](../CLASS_WISE_RECOMMENDATIONS.md).

## What was kept from the original

- **The recommendation model.** The Pearson calculation, its weights (.55, .35, .10), the trained interest model (`m1-tirt-map-2026.12.0`) and the ability scoring are unchanged. So are `interests.py`, `abilities.py`, `congruence.py`, `rules.py` and every file in the scorer's `data/` folder. `recommend.py` gained optional settings for which paths to rank and how many to show; without them it gives the original result.
- **How we know.** 240 made-up students were scored by the original code first, and the answers were stored. The merged code must give the same answers (TC-ML-01 to TC-ML-03). A class stage may group and explain paths. It never changes their order or fit.
- **Skill Labs,** individual sign-up with a family link, paper slips and the counsellor panel.

## What was left out

- The new field-based recommendation formulas and the changed Pearson weights.
- SMS and WhatsApp messages. Parents are asked by email only, so no new outside company sees their numbers.

## What was added

- Guidance stages for Classes 8 to 12. A student can join in any class and say what they studied before. Class 12 shows an interest summary and courses, never degrees, universities, admissions or merit.
- Names and roll numbers (stored encrypted), consent by a private emailed link, and a one-time code on shared reports.
- Progress for all three games. Paths open when all three are completed.
- Class pages for teachers, a cache for class lists, read-aloud, crash screens, and staff removal.

## The 21 commits

| # | Commit |
|---|---|
| 1 | feat(database): add names, consent requests, game progress, releases and study history |
| 2 | feat(scoring): let the recommender rank a chosen pool and lock the original results |
| 3 | feat(scoring): add guidance stages for classes 8 to 12 around the original ranking |
| 4 | docs(api): extend the contract to version 1.9 for enrolment, consent, progress and results |
| 5 | feat(api): send designed emails through a queue with retries and honest statuses |
| 6 | feat(api): enrol students with a name and roll number and keep what they studied |
| 7 | feat(api): keep one email per person and let school admins remove staff |
| 8 | feat(api): save the progress of each game and check that all are completed |
| 9 | feat(api): give class-wise results, releases and family wording |
| 10 | feat(api): ask parents by a private link and protect shared reports with a code |
| 11 | feat(api): add the class pages for teachers with a version-checked cache |
| 12 | feat(dashboard): add a crash screen, a QR code for sign-in setup and early link checks |
| 13 | feat(dashboard): add the class pages for students, forms, game progress and results |
| 14 | feat(mobile): keep the app steady after errors and read pages aloud |
| 15 | feat(mobile): join with a name, a roll number and a parent email |
| 16 | feat(mobile): make the three story games easier to follow, hear and resume |
| 17 | feat(mobile): show guidance for classes 8 to 12 around the original results |
| 18 | feat(mobile): show the progress of every game and unlock results when all are completed |
| 19 | chore(dev): run the merged system locally with demo data, test mail and stage checks |
| 20 | test(e2e): follow a class from joining to the shared report in a real browser |
| 21 | docs: explain the class-wise guidance, consent by email and the 2027 integration |

## Database

Migrations 0019 to 0022 only add to the database or fill new columns. One deliberate clean-up is included: queued SMS messages are cancelled and their text is emptied. There is no automatic downgrade, so **back up the database before upgrading**.

The upgrade from 0018 was run on a test database with made-up records. No rows were lost, old results stayed readable, and the final tables were identical to a fresh install. No real database was upgraded.

## Tests on the merged system

| Suite | Result on 2 Jan 2027 |
|---|---|
| API, against PostgreSQL 16 | 451 passed |
| Scoring package | 166 passed |
| Phone app | 382 passed; typecheck and lint clean; Android JavaScript bundle built |
| Dashboard | 46 passed; typecheck clean; build passed |
| Browser tests | 36 passed (in three runs, one per group of files) |
| Content checks and docs audit | 0 problems |

Steps 1 to 11 were tested one by one against the database. Steps 12 to 18 were tested one by one with typecheck and unit tests. Steps 19 to 21 were tested as part of the finished system.

The original code had one failing test before this work: `test_an_adult_with_a_recorded_form_a2_consents_for_themself` used a fixed birth year and broke when 2027 began. Step 1 fixes it.

## Not tested, and known limits

- **Valley Explorer sends slightly different evidence.** At a fork the student may now pick from all six jobs, not only the three shown. Such a pick counts as chosen over five others instead of two. The workshop allows five jobs instead of three, and the job texts are simpler. The scoring code is the same, but the same student could give it different answers than before. This has not been studied with real students. The game version is now `ve-2.3.0`, so the data can be told apart.
- **No real email was sent.** Messages were read in a local test mailbox.
- **No load test.** Nothing here shows how many students can use the system at once.
- **The merged app was not run on an emulator or a phone.** The browser tests use a simulated phone.
- **Package advisories.** The phone app's packages have 8 known advisories (7 moderate, 1 low), all in the original too. Nine high ones in `ws` and `js-yaml` were fixed after the merge by updating both packages.
- **One email belongs to one person,** so two children of the same parent cannot both use that parent's email yet.
- **The consent link has no one-time code.** Anyone who gets the email can answer it. Shared reports do ask for a code.
- **Interest areas are not equal in size.** An area with more paths has more chances to rank high.
- **Old phone numbers** stay stored (encrypted) but are not used.
- **Approval is needed before use with real students:** real names and consent by email need the ethics, supervisor and school approvals in ADR-0018.
