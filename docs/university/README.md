# University templates (Riphah FYP)

Updated versions of the Faculty of Computing templates, filled in with the current Rahyaab scope (SRS v1.3, 5 Nov 2026).

| File | Template | What changed |
|---|---|---|
| `Template-01 Project Team - Rahyaab.docx` | 01: Project Team | New title (class 8–12); full team table. **Fixed:** Zahid Bashir's email was 55481 (Daniyal's) and is now 55428 |
| `Template-02 Initial Proposal - Rahyaab.docx` | 02: Initial Proposal | The description rewritten for the game-only design, frameworks, models, privacy and validation |
| `Template-04 Proposal and Plan - Rahyaab v1.5.docx` | 04: Proposal & Plan | **v1.5:** change record; all proposal sections rewritten (opportunity, existing system, problem, solution, 7 modules); faculty changes table; WBS; roles and responsibility matrix; approval blocks |

> **These `.docx` files are not pushed to GitHub.** They contain the team's phone numbers, so `.gitignore` excludes `docs/university/*.docx`. Keep them on your machine or a private drive, and submit them as the coordinator asks. The one exception is `RahYaab - Logical Design.docx`, which has no personal data and is tracked with the FYP-I diagrams in `fyp1-diagrams/`.

## Before you submit

1. Open each file in Word.
2. Add the Riphah logo to the cover (the original templates had it; it isn't in this repository).
3. Check the formatting the templates ask for: Times New Roman 12 pt, justified.
4. Ask the supervisor to sign the change record and the approval page.
5. Template-04 v1.5 changes the scope from the submitted v1.4 (class 8–12 instead of 9–12; Big Five and questionnaires removed). Get supervisor approval first, and record it in "List of Faculty Proposed Changes".

## Templates still to come, and where their content is

| Template | When | Source in this repository |
|---|---|---|
| 03: Proposal presentation | Done (submitted) | — |
| **05: Project report**, chapters 1–5 for FYP-1 | End of FYP-1 | Ch 1 Introduction: `docs/project/PROJECT_BRIEF.md`, SRS §1–3 · Ch 2 Literature and market survey: `docs/research/reports/` · Ch 3 Requirements: `docs/project/SRS.md`, `MVP.md` · Ch 4 Design: `docs/architecture/SYSTEM_DESIGN.md` + `diagrams/`, `design/` · Ch 5 Implementation: code + `docs/testing/` |
| **07: Progress presentation** | After FYP-1 finals | `docs/project/SCIENTIFIC_BASIS.md` §6 (demo script), the screens in `design/screens/png/`, the V1 simulation results |
| 06: Final presentation | End of FYP-2 | The same, plus the pilot results (V2–V8) |
| 08: Monthly attendance | Monthly | Supervisor meeting notes |

A Template-05 report skeleton can be generated from these sources when FYP-1 writing starts.
