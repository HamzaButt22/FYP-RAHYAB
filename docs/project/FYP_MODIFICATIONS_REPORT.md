# FYP modifications: what was built and how it was tested

1 January 2027. Plan and design decisions: [FYP_MODIFICATIONS_PLAN.md](FYP_MODIFICATIONS_PLAN.md). This page describes the work as it was on 1 January. The merge on 2 January changed some of it (SMS and WhatsApp were removed, class stages added): see [INTEGRATION_REPORT_2027.md](INTEGRATION_REPORT_2027.md).

## Summary

All the requested features are built, and the automated tests pass. Three things are not proven:

1. **Real SMS, WhatsApp and email.** No accounts are set up, so messages were only written to a test log.
2. **Playing all three games to the end by hand.** On the emulator I tested every control, but not a full play-through to a result.
3. **Use with real students.** The consent text is a draft, and the change from nicknames to names needs approval first (see Known issues).

## Features

| # | Feature | Where the user sees it | Main code |
|---|---|---|---|
| F1 | Home in every game; the game opens again where it was left | Student app | `game/GameScreen.tsx`, each game's top bar |
| F2 | Resume or Restart, with a question first; only that game changes | Home, activities page, in-game menu | `game/gameActions.ts` |
| F3 | Progress bars from real progress | Student Home; dashboard "Progress" | `game/status.ts`, `completion.py` |
| F4 | Skip a game; it's never used as evidence | Home, in-game menu | `game/weekLoop.ts`, `completion.py` |
| F5 | No result before all games are completed, also checked by the server | Activities and results pages | `completion.py`, `routers/results.py` |
| F6 | One class code for the whole class | Dashboard class settings | `codes.py`, `routers/class_hub.py` |
| F7 | Joining with name, roll number and class code; nickname optional | Join page | `people.py`, `app/(onboarding)/join.tsx` |
| F8–F13 | Parent consent by secure link, one-time code, statuses and history | Dashboard "Students"; parent page `/c/…` | `consent_requests.py`, `parent_otp.py`, `notify.py` |
| F14 | Teacher approves results, or automatic for the class | Dashboard "Results" | `releases.py` |
| F15 | Parent gets a secure result link | Parent page `/p/…` | `releases.py`, `routers/parent.py` |
| F16 | Class lists are cached | Faster dashboard | `class_cache.py` |
| F17 | Every change reaches the app, server, dashboard, parent pages and documents | – | – |
| F18 | Seven diagrams | – | [`fyp1-diagrams`](../university/fyp1-diagrams/README.md) |

The Pearson match (`congruence.py`), ranking, top three and Plan B were not changed.

## Database

Migration `0019_fyp_modifications.py`. It only adds: new columns are empty or have a default, so old students, consents and results stay valid.

- **New tables:** `game_progress`, `consent_request`, `result_release`, `notification`, `notification_channel`
- **New columns on:** `school`, `school_class`, `staff_user`, `student`, `guardian_contact`, `share_link`, `otp_challenge`
- **Kept encrypted:** student names, parent phone numbers and emails, class codes, links waiting to be sent
- Results made before the change wait for a teacher's approval before they can be sent to a parent

A new database and an upgraded old one end with the same tables. `schema.sql` now creates each database role only when it is missing, so two databases can share one server.

## Server

New routes: `/v1/me/games` for the app; class settings, code, students, contacts, consent requests, progress and results under `/v1/dash/…`. All are in `docs/api/openapi.yaml`.

**One breaking change:** joining now needs a name and a roll number. An older app version can't join a new student. Students who already joined are not affected.

## Caching

| | Without | With |
|---|---|---|
| Average answer, students list | 10.0 ms | 7.0 ms |
| Database queries in the test | 1,000 | 620 |
| Answered from the cache | – | 95% |

The database raises a version number on every change, so the cache never shows old data. Details: [CACHING.md](../architecture/CACHING.md).

## The separate version

It is kept in a separate folder outside this repository. It has its own README, settings template, dependency files, migrations, database, ports and app name.

- **Left out:** Skill Labs and the circuits bench; the trained interest and ability models, their parameter files and training scripts; NumPy and SciPy
- **Kept:** everything else, including `congruence.py` unchanged, `path_fit()`, stream recommendation, top three and Plan B
- **Start:** `python tools/dev.py up`. **Test:** `python tools/dev.py check`
- **Checked:** started from an empty database; server 422, scoring 85, app 272, dashboard 43 and browser 24 tests passed; the app opened on the emulator

**Results can differ between the two versions.** The full project uses a trained model for interest scores. The separate one counts choices. With 1,500 made-up students, 1,110 got a result in both, and 53% of those had the same first path. The trained model did better in the project's own December simulation, and win counts did better in this new one, so neither is proven. See `docs/SCOPE.md` in that folder.

## Tests

| Area | Result | Details |
|---|---|---|
| Student enrollment | Pass | Automated, and joined by hand on the emulator |
| Shared class code | Pass | Automated, browser and emulator |
| Game resume | Pass | Automated; by hand in all three games, also after closing the app |
| Game restart | Pass | Automated; by hand in Valley Explorer |
| Game skip | Pass | Automated; by hand |
| Progress indicators | Pass | Automated; the app and server showed the same numbers |
| Completion validation | Pass | Automated on the app and server; exact message seen on the emulator |
| Consent workflow | Pass, except real delivery | Browser test from request to approval. Real SMS, WhatsApp and email **blocked**: no accounts |
| Parent OTP | Pass, except real delivery | Right, wrong, expired and used codes. Code read from the test log |
| Recommendation sharing | Pass, except real delivery | Manual and automatic approval, stopped link, second phone |
| Caching | Pass | Measured, and no old data after changes |
| Pearson engine | Pass | 126 scoring tests; code unchanged |
| Separate project | Pass | Its own full check, from an empty database. A native Android build of it was **not done** |
| Regression tests | Pass | Server 424, app 352, dashboard 43, browser 24, scoring 126; nothing skipped or failed |

How each kind was done:

- **Automated:** the tests above. The student's phone in the browser tests is simulated.
- **By hand:** Android emulator, API 37.
- **Blocked:** real message delivery.
- **Not done:** a full play-through of all three games to a result on the emulator; an iPhone; a new native build of either app (the development build already installed was used, and both Android bundles were built).

## Problems found and fixed on the way

- Parent contacts could not be saved from a browser on another address (a missing permission in the server's cross-site rules)
- Resume made the student do the finger warm-up again
- Story scenes started from the first line after the app was closed
- Opening pages of Naya Shehar and four pages of Valley Explorer had no Home button
- `python tools/dev.py test` ran on your own local database. It now makes its own
- `python tools/dev.py e2e` failed on a new computer, because individual sign-up was off
- The GitHub checks lacked the setting for the new message tests. Fixed in `ci.yml`, but it has not run on GitHub yet
- One old test failed from 2027 on, because it used a fixed birth year

## Known issues

**Needs a decision or approval before real use**

- Storing real names reverses the "nicknames only" decision of 6 December 2026. The paper consent forms (also in Urdu), privacy policy, school agreement and ethics approval must cover names, roll numbers and parent contacts first. [ADR-0018](../architecture/adr/ADR-0018-keep-names-roll-numbers-and-parent-contacts-encrypted-and-ask-parents-online.md) lists the approvals.
- The name and roll number reach the server when a student joins, before the parent says OK.
- The digital consent text is a draft.
- Twilio would be a new outside company that sees parents' numbers.

**Needs setup:** SMTP for email; Twilio for SMS and WhatsApp, with three approved WhatsApp templates; a public https address for the links. Steps: [NOTIFICATIONS.md](../devops/NOTIFICATIONS.md).

**Limits**

- A game that isn't finished starts again on a new phone. Its save stays on the old phone.
- A completed game can't be restarted.
- Classes are 8 to 12. "7A" in the request was treated as an example.

## Documents

- **New:** the plan, this report, `PROGRESS.md`, `CACHING.md`, `NOTIFICATIONS.md`, ADR-0018, seven diagrams with explanations
- **Updated:** requirements (FR-116 to FR-126), API, test cases, evidence, screens, privacy policy draft, DPIA, data governance, security, consent forms, development log, READMEs
