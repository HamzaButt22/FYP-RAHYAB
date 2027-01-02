# Class-wise recommendations (classes 8 to 12)

Added on 1 January 2027. What a student sees depends on their class. Class 12 is the last stage.

## What each class is for

| Class | The three cards | Below the cards | `mode` |
|---|---|---|---|
| 8, explore | Broad interest areas, each with school subjects and something to try | Subject groups to ask about, beginner courses | `explore` |
| 9, subjects | Matric subject groups offered on the student's board | Related interest areas, beginner courses | `matric` |
| 10, stream | Intermediate streams the Matric group can lead to | Related interest areas, courses, streams that suit the interests but not the group | `inter` |
| 11, continue | The student's own stream first, then two interest areas | Fields that join the stream and the interest, courses, at most two other streams to check first | `continue` |
| 12, summary | The three strongest interest areas | Fields that join the stream and the interests, beginner and intermediate courses | `summary` |

O Level students in classes 9 and 10 still get the A Level subject bundles (`alevel`), as before. A section with nothing in it is not shown.

## How a suggestion is made

The original recommender does all the ranking, in every class: interests from the trained model (`interests.py` with `data/m1_item_params.json`), `congruence.py` (Pearson correlation; 55% interests, 35% puzzles, 10% marks) and the same evidence checks. `stages.py` sits around it: it decides which paths are ranked and what is shown. It has no formula of its own. `tests/test_original_model.py` (TC-ML-01 to TC-ML-03) compares 240 made-up students with the results of the version before the class stages.

Three things are kept apart on every suggestion:

1. **Interest suitability** (`fit_band`, `reasons`): from the games and marks.
2. **Academic compatibility** (`academic`): how it sits with what the student studies: `current`, `open`, `verify`, `change_needed` or `not_practical`.
3. **Academic continuity** (`continuity`): what following it would change, and whether an official rule backs that (`verified`).

So game results alone never decide. Examples:

- Class 10, Computer Science group, strong interest in medicine: Pre-Medical is not one of the cards. It appears under "Other directions", with "It needs Biology at Matric".
- Class 10, Humanities group, interest in computing: ICS is under "Other directions" with "we have no official rule. Ask the college first". We found no source that closes it, so it is not called closed.
- Class 11, Pre-Medical, strong interest in computing: Pre-Medical stays first. Computing is something to learn next to it, with Python, data analysis and bioinformatics. ICS is only an option to check, with the possible lost year.

**Interest areas.** The original recommender ranks the class 11–12 paths in `streams.json`. An area then takes the place, the fit and the reasons of its best-ranked path; the stored result names that path (`features.area_source`). No area has an interest profile of its own. One consequence: an area with more paths inside it has more chances to rank high. The areas hold different numbers of paths, so a counsellor should review the grouping.

## New and returning students

- A **new** student can join in any class. They give their class, board and current group or stream. In classes 11 and 12 they can also give their Matric group ("Your Matric group before this"). Nothing assumes they started in class 8.
- A **returning** student's old class, board and group are kept in `academic_record` each time they change. Before this, moving up a class erased the old group.
- Missing details are named on the screen with a button to add them. They are never guessed.

## How progression is tracked

- `recommendation` holds every result ever made. `academic_record` holds what the student told us they study. Both are append-only.
- A result compares the two: "We suggested before…" and "You are now in…". **A suggestion is never read as a choice.** Without a stream from the student, the screen says "We do not know what you chose".
- New answers make a new result. The old one stays. A type that is newly among the two strongest is named as new.
- Results from before this change carry no class. A Matric group in them counts as class 8 advice, a stream as class 10 advice (used from class 11), and anything else is left out.

## Why class 12 is limited

The product ends at class 12. From class 11 on, no result names a university, a degree, an admission or a merit rule, and class 12 shows no "is your stream right for you?" check. `tools/check_stages.py` and the SC-08 tests check the wording. Some online courses in the list are made by universities; they are open beginner courses, and the result screen and family report show the course title only.

The Explore tab follows the same rule: for classes 11 and 12 it has no "After Intermediate" list, and the path and job pages do not name or open those fields. Classes 8 to 10 still see them.

## Where it is

| Part | File |
|---|---|
| Areas, joining fields, topics | `design/game/frameworks/stages.json` (checked by `tools/check_stages.py`) |
| Logic | `backend/scoring/src/rahyaab_scoring/stages.py`; offline copy `frontend/mobile/src/results/stages.ts` |
| History and results API | `backend/api/src/rahyaab_api/routers/profile.py`, `results.py` |
| Words for family and teacher | `backend/api/src/rahyaab_api/guidance.py` |
| Words for the student | `stage` in `frontend/mobile/src/i18n/locales/en.json` |
| Database | migration `0020_class_stages.py` |

After changing `stages.py` or `stages.json`: change `stages.ts` too, run `node scripts/copy-streams.mjs` in `frontend/mobile` and `uv run python tools/golden_profiles.py` in `backend/scoring`, then the tests.

## Database change

Migration 0020 adds one table (`academic_record`) and allows three more `mode` labels. No existing row is changed, and the active models stay the same (`m1-tirt-map-2026.12.0`, `m3-congruence-2026.11.1`). It cannot be undone by a downgrade; restore a backup instead.

## Not done, or not known

- The area grouping, joining fields, activities and topic choices are the team's draft. A counsellor has not reviewed them.
- Which school offers which group is not in our data, so the app says "Ask if your school offers this group".
- The rule that Humanities students cannot enter science streams, and the stream-change rules in class 11, have no official source here. They are shown as "ask the college".
- No checked course is known for some topics, such as Introduction to Bioinformatics. The screen says so.
- The offline result leaves out what changed since earlier classes and the stream check. Both come back with the server's result.
- Nobody has measured whether these suggestions help real students. That needs a pilot.
