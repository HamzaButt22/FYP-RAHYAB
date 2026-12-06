# Assessment frameworks as data

These files turn the frameworks in `design/game/GAME_DESIGN.md` (sections 11–12) into data that the game script, the app and the scoring service can all read. Version 1.0.0, 2026-11-04; `streams.json` 1.5.0, 2026-12-03.

| File | What it holds |
|---|---|
| `riasec.json` | The six RIASEC types in plain words, and the 12 week-planner activities with their hidden type tags |
| `pairs.json` | The 15 Dil/Duniya type pairs, coverage targets, and a balanced 4-week target schedule (sides and voices counterbalanced) |
| `abilities.json` | The 6 ability task families, the ICAR item family each follows, and scoring rules |
| `work_values.json` | O\*NET's six work values and the 6 story dilemmas (with the two options written out) that the value moments ask before each week's last game (FR-92, `modules/valueMoment.tsx`); a value is named on Results only when picked every time it was offered, never part of the fit |
| `streams.json` | Paths by class with RIASEC profiles, ability support and eligibility gates:<br>• **class 8:** 4 Matric groups, including Matric Technical, and O Level (Explore only);<br>• **classes 9–10:** 10 paths, including DAE, technical and vocational (TEVTA/NAVTTC), A Level, and early nursing or allied health;<br>• **classes 11–12:** 19 fields, including engineering technology, nursing and allied health, pharmacy, agriculture and veterinary, CA/ACCA, armed forces, hospitality, IT skills, and fine arts and fashion.<br>Paths marked `verify: true` must be checked before the pilot. Since v1.1.0 it also holds:<br>• `routes`: switch group, re-take class 9, additional subject, switch stream, alternatives, and the anti-push rule;<br>• `age_rules`: age bands, consent by age, the over-age soft check;<br>• `situations`: the "My situation" options.<br>See `docs/project/EDGE_CASES.md` |
| `scoring.json` | Settings for models M1–M3, confidence levels, the letter reveal, fairness limits and what is never scored |
| `vignettes.json` | Blinded student profiles (no name, no gender) the counsellor panel ranks for the M3 labels (FR-79, D-08). **The current 150 are synthetic** (`backend/scoring/tools/vignettes.py`): a pipeline test, replaced by the research set before the panel starts |
| `careers.json` | The career pages (FR-61, S-16): the 121 O*NET 31.0 jobs the paths lead to, with the O*NET title and description unchanged, the two strongest interest types and the Pakistani paths that lead there; no US pay or outlook. Written by `tools/careers.py` from the O*NET CSV files (CC BY 4.0; the credit line is in the file and on every page); `pnpm streams` copies it into the app |

**Rules:**
- Writers tag Ink choices with the codes used here: `#type:R` on each of the two options and `#item:id` on the line before them (`design/game/story/README.md`).
- A CI check compares the script's tags against `pairs.json`.
- Stream profiles and gates are a first version: replace the profiles with O\*NET-derived values and counsellor AHP weights, and re-check the gates every year before each pilot or release.
- Every `routes` entry starts as `verified: false`. The app hides an unverified route's board-specific details and shows "Check with your board" instead.

## Entry requirements and entry tests (streams.json 1.5.0, 2026-12-03)

Library information only: no scoring weight or RIASEC value changed.

- **`requires`** on most paths: the subjects or group needed first (plain strings, shown under "What you need first").
- **`gates`**: 22 new rules, each with `applies_to`, `source_name` (the short name the app shows next to "Checked <date>"), `source`, `source_url`, `verification` and `last_verified`. An `unverified` gate has `check_with` instead of a source: the app shows "Not checked yet: ask <check_with>" and never states it as a rule. `a_level_equivalence` is now `primary` (IBCC pages read), so the A Level → medicine door no longer says "check with your board".
- **`test_info`**: each name in a path's `tests` list is explained once (`run_by`, `for`, source and date). `tools/check_streams.py` fails CI if a listed test has no entry, or an unverified gate or test has no `check_with`.
- **O Level**: `by_class["8"].library_paths` holds the Cambridge O Level entry. It appears in Explore after class 8, but it has no RIASEC profile, so the scorer, the profile groups and the parent page never see it (they read `paths` only).
- Merit and closing marks are never stored. A figure appears only with its institution, session and source (SRS FR-68: no older than 2 admission cycles).

| Checked on 2026-12-03 from the official page | Reported by a news outlet | Not checked yet (app says who to ask) |
|---|---|---|
| IBCC: O Level 8 subjects for Matric, Science group subjects, grade-to-marks table, A Level groups · MDCAT 2026 (PM&DC notice: five conducting universities, 16 Aug, 180 MCQs) · UET Lahore ECAT and 60% (Fall 2026) · NUST, FAST-NUCES, GIKI marks and tests (2026) · LUMS tests (Fall 2027) · NTS NAT · HEC USAT categories, HAT, LAW-GAT · HEC UGEP V1.1 has no single first-year BS minimum · PNMC BSN 50% · Pharm-D 60% (PU, UVAS) · DVM 60% (UVAS 2026) · ICAP CA routes and QAT · NCA 45% and admission tests · ISSB | LAT pass mark 50/100 and that LLB needs it (ProPakistani, Mar and Oct 2026) · existing PM&DC gates (The Nation) and PEC pre-medical route (ProPakistani) | DPT and allied health marks · nursing after Matric · Pharmacy Council's own rule (site did not load) · armed forces marks and age (join sites did not load) · DAE admission (PBTE) · B.Tech / NTC marks · college rules for which Matric group fits FSc, ICS, I.Com, FA · TEVTA/NAVTTC courses |

Sites that failed on 2026-12-03: pharmacycouncil.org.pk (DNS), ahpc.gov.pk (DNS), joinpakarmy.gov.pk and joinpaf.gov.pk (certificate error), ntc.org.pk (timeout), pbte.edu.pk/admission (404). The MDCAT pass mark stays out of the data on purpose (PM&DC changes it each session; in April 2026 it allowed universities to drop it to 52% for MBBS and 47% for BDS for vacant seats, Dawn 10 Apr 2026).

## Stream library: facts still to add (FR-60)

The app's stream library (Explore tab, `frontend/mobile/src/library/`) shows only what is in `streams.json`. It already shows who a path suits, entry tests, requirements, where it leads and its doors. Three facts are missing for almost every path, and the page says "Still being checked" until they are added. Add them per path, each with a source and a check date (`tools/check_streams.py` rejects them otherwise), then run `pnpm streams` in `frontend/mobile` to refresh the app's copy:

```json
"subjects_by_board": {
  "FBISE": { "subjects": ["Physics", "Chemistry", "Biology"], "source_url": "https://...", "last_verified": "2026-11-20" }
},
"duration": "2 years",
"cost_estimate": { "min_pkr": 20000, "max_pkr": 150000, "per": "year", "source_url": "https://...", "last_verified": "2026-11-20" }
```

Board codes: FBISE, PUNJAB, SINDH, KPK, BALOCHISTAN, AJK, CAMBRIDGE, OTHER. Cost is always shown as an estimate. The example values above are placeholders, not facts.
