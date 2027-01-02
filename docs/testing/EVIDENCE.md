# Evidence register: tests, experiments and checks

One page that lists what has been **run**, with its result and date, so the committee can see the testing and experiment evidence the FYP guide asks for (`docs/project/COMMITTEE_QA.md` §2–3). What is only **planned** is listed separately. Update the date and numbers every time you re-run something.

## 1. Automated tests (run on 2 Jan 2027, merged system)

| Suite | Command | Result |
|---|---|---|
| API (FastAPI, against PostgreSQL 16) | `python tools/dev.py test` | 451 passed, 0 skipped |
| Scoring package (Python) | `uv run pytest` in `backend/scoring` | 166 passed |
| Phone app (TypeScript, Node test runner) | `pnpm test` in `frontend/mobile` | 382 passed |
| Dashboard (Vitest) | `pnpm test` in `frontend/dashboard` | 46 passed |
| Browser tests (Playwright: class journey, parent report, family OK page, dashboard, plan, every page, crash screen, email) | `python tools/dev.py e2e` | 36 passed |
| Typecheck and lint (phone app) | `npx tsc --noEmit`, `npx expo lint` | 0 errors, 0 warnings |
| Documents | `python tools/docs_audit.py` | 0 problems |
| Content data | `tools/check_concepts.py`, `check_courses.py`, `check_streams.py`, `check_names.py`, `check_stages.py` | 0 problems (35 topics, 72 check items, 41 courses) |

Every test name carries its `TC-` ID from [`TEST_CASES.md`](TEST_CASES.md). CI (`.github/workflows/ci.yml`) runs the same suites on every pull request, together with gitleaks and CodeQL.

## 2. Experiments and simulations run so far

| Date | What | Result | Where |
|---|---|---|---|
| 18 Nov 2026 | **Persona check:** 17 simulated students (fixed likes plus randomness, 200 plays each on the real 30-choice schedule) and pure random tapping, through the recommender | Clear students got the expected paths. Random tapping was first ranked 100% of the time; after the fix (differentiation ≥ 0.50 and repeated-pair agreement ≥ 0.60) it is ranked about 11% of the time and "fairly sure" about 1% | [`SCIENTIFIC_BASIS.md`](../project/SCIENTIFIC_BASIS.md) §4.3 |
| Nov 2026 | **Golden profiles:** 200 synthetic students (seeded, no real data) run through the Python scorer; the phone's TypeScript copy must give the same top 3, bands, confidence and mode | Parity test passes in the phone suite above (TC-SCORE-02, T-PAR-03) | `backend/scoring/tools/golden_profiles.py`; `frontend/mobile/src/results/golden.json` |
| 12 Dec 2026 | **V1 M1/M2 simulation** (feasibility only) on held-out open RIASEC respondents; game choices simulated from their ratings | Calibrated Thurstonian IRT (tirt-map): profile r **0.831** at 40 choices (30 forced choices + 10 taps), **0.874** on the raw scale, so the SRS r ≥ .80 target is met there; 0.795 at 30 choices (not met); the interim count scorer reaches 0.696. Gender DIF: no item flagged, largest ΔR² 0.001 (flag at 0.035). RK-19 identification: with taps the level is identified (level r 0.838, prior share 0.284); with pairs only it is not (level r 0.044), which is why the taps are needed. With a separate 4-item truth the reachable ceiling is about 0.638 (split-half), and tirt-map reaches 0.573, 90% of it. Not evidence that the game measures Pakistani students’ interests (that needs V2–V6). Since 13 Dec 2026 live results use tirt-map when the estimate is ready (row below) | [`V1_M1_SIMULATION_REPORT.md`](V1_M1_SIMULATION_REPORT.md) |
| 13 Dec 2026 | **TIRT-MAP wired into live results** (TC-SCORE-28): `/v1/results/compute` passes the student's reaction taps with the forced choices to the calibrated M1 scorer | Tested: choices + taps (42 answers, all six types) give a result under `m1-tirt-map-2026.12.0`, still marked provisional; without taps, below readiness or with no parameter file the result is the m1-counts result (same hash); re-activating m1-counts in the model registry is the rollback (taps ignored). Not yet done: re-tuning the recommender's cut-offs for the TIRT scale, and the phone's offline scorer (still m1-counts) | `backend/scoring/tests/test_recommend.py`, `backend/api/tests/test_results.py`, migration `0018_m1_tirt_map.py` |
| 1 Jan 2027 | **Class cache** (NFR-09), measured with `backend/api/tests/bench_class_cache.py` on one computer | Average answer 10.0 ms without the cache, 7.0 ms with it; 38% fewer database queries; 95% of reads from the cache | [`CACHING.md`](../architecture/CACHING.md) |
| 1 Jan 2027 | **With and without the trained interest model:** 1,500 made-up students, 30 choices and 18 taps each | Both versions gave a result for 1,110. The first path was the same for 53%; on average 2.1 of 3 paths were the same. In this test win counts were closer to the made-up truth (r 0.91 against 0.85), the opposite of the V1 simulation above. It depends on how taps are made up, so neither settles it | the separate core version |
| 11 Nov 2026 | **O\*NET 31.0 path profiles** built from the O\*NET database | Written into `streams.json` with the O\*NET version and occupation codes | `tools/onet_profiles.py` |
| Dec 2026 | **Games tested separately** before joining the app (Valley Explorer, Apna Mela, Naya Shehar) | Their own reports | `archive/games/G1-valley-explorer/COMPLETION_REPORT.md`, `archive/games/G3-naya-shehar/docs/TESTING.md` and `MEASUREMENT.md` |

## 3. Checked by hand on an Android emulator (API 37)

| Date | What was checked |
|---|---|
| 13–14 Nov | Join with a class code and the consent slip, end to end against the local API |
| 11 Dec | Electronics bench: half adder pass and fail, Ohm's law, the DMM fuse and the bench supply's current limit, finding a faulty chip, dark mode with 200% text. Screenshots and a 70-second recording were shared with the team |
| 1 Jan 2027 | Join with name and roll number; family OK picked up; all three games: Home, Resume (also after the app was closed), game menu, Skip; Restart with its question (Valley Explorer); progress the same on the server; the "not completed yet" message. Later the same day: Home and the menu on Valley Explorer's opening page |

## 4. Known failures and gaps (2 Jan 2027)

- **Real delivery not tested:** no email account is set up. Messages were read in a local test mailbox. SMS and WhatsApp were removed on 2 Jan (ADR-0019).
- **The merged app was not run on an emulator** on 2 Jan; the emulator checks in section 3 were made before the merge.
- **Not done by hand:** finishing all three games on the emulator and seeing the result there. The browser tests cover that path with a simulated phone.
- **Typing test, fixed 1 Jan 2027:** one browser test typed in the same few milliseconds as the form appeared, and the text was lost. Text typed 20 ms later or more was never lost in 72 tries. The test now waits for the page.

- **TC-GAME-11 was flaky** (fixed 11 Dec): the result read events in `event_id` order, and two events in the same millisecond could swap, so a changed value pick was sometimes lost. Events are now read by run, then by the run's `seq`. The test passed 20 runs in a row after the fix.
- **Pinch-zoom on the bench** and the "removed" message were not checked on the emulator.

## 5. Planned, not yet run

| ID | What | When | Where |
|---|---|---|---|
| V2–V8 | Pilot studies: validity against the O\*NET Mini Interest Profiler, reliability, usability (SUS ≥ 70), fairness | FYP-2, after ethics approval | `SCIENTIFIC_BASIS.md` §5–5.2 |
| Baselines | Random, rules only, questionnaire only, Rahyaab; NDCG@3, top-3 hit rate, κ with a counsellor panel | FYP-2 | `SCIENTIFIC_BASIS.md` §5.2; ADR-0006 |
| Load | Spike (300 joins in 60 s), soak (8 h), break-point | FYP-2 | `TEST_STRATEGY.md` §3.1 |

No real student data has been collected. All tests use made-up data.
