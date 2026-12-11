# Development log

What was built, when, and by whom, from the Git history (pull request numbers in brackets) and the team's notes. This is the progress record for the FYP guide's "progress logs" and "Git history" evidence (`COMMITTEE_QA.md` §2). Add a dated entry at the end of each working week.

**Contributors (commits on `main`, 11 Dec 2026, without merges):** Zahid Bashir 201, Hamza Butt 49, Daniyal Sarwar 1, and Dependabot 56 (dependency updates). Squash merges credit each pull request to its author.

## October 2026: research and first prototypes

| Date | What |
|---|---|
| 13–16 Oct | Repository created. Big Five career game demo and the draw.io system design (now in `archive/`) |
| 21–27 Oct | FYP-RAHYAB repository; game-level research merged (#1, #3) |
| Late Oct | Literature review, the 12 full-text papers (`docs/research/papers/`), the three research reports |

## November 2026: design documents, then the app

| Date | What |
|---|---|
| 2 Nov | RahYaab Application prototype updated (now `archive/prototypes/rahyaab-application/`) |
| 4–8 Nov | SRS, MVP, test strategy and cases, security, ethics, 35 PlantUML diagrams, OpenAPI, ADRs and RFCs |
| 9 Nov | Repository reorganised into the monorepo; CI/CD, Docker, Kubernetes (#4) |
| 10 Nov | Join with a class code: validation, age rules, consent slips, rate limits, device-bound tokens (#15). Signed token refresh with rotation (#16) |
| 11 Nov | Age assurance from school records (#24); O*NET 31.0 path profiles and verified board routes (#25); shape-based interest matching (#28) |
| 13 Nov | Android development build (#29); app shell (#30); new-computer setup guide (#31) |
| 14 Nov | S-03 Join and S-04 consent slip with the Keystore device key (#34); class-code security (#35); class lists, removal, device blocking (#36); encrypted slips and archive (#37) |
| 15 Nov | Game–app contract v1 and the game lab (#39); event sync with an encrypted outbox (#40); rules engine, interim interest scorer and Your paths (#44); the week loop (#45) |
| 16 Nov | English-only interface (ADR-0016, #47); ethics package (#49); profile screen (#50); read aloud (#51) |
| 17 Nov | Ink story host (ADR-0009, #53); stream library (#54); accessibility settings (#55) |
| 18 Nov | Staff sign-in (#70); teacher dashboard data (#71); consent forms on the dashboard; school set-up; family links and the parent report page (RFC-0004); honest confidence: random tapping no longer ranked. **Persona check** (`SCIENTIFIC_BASIS.md` §3) |
| 19–20 Nov | Share with family S-14 (#78); database documentation (#77); Apna Mela and Valley Explorer game designs (#79, #80) |
| 21–28 Nov | Game 1 Valley Explorer, Game 2 Apna Mela, Game 3 Naya Shehar built as separate apps (now `archive/games/`); Playwright browser tests (#82) |

## December 2026: one app, results, labs

| Date | What |
|---|---|
| 2 Dec | CI security fixes (#111); the three games put into the main app (#116) |
| 3 Dec | Naya Shehar in the week plan (#120); student screens polished (#121) |
| 4 Dec | Weekly letter and diary (#122) |
| 6 Dec | Results use puzzles and marks; O Level and entry rules in Explore (#123) |
| 7 Dec | MVP features: profiles, offline result, Blueprint, careers, research export (#124); Skill Labs demo for the supervisor (#126); G3 dashboard hardening (#127) |
| 9 Dec | Valley Explorer rewards (#133). Skill Labs moved into the main app; concept map (35 topics); learning checks for Pre-Medical and Pre-Engineering (72 draft items); My courses with teacher confirmation (FR-111–114) |
| 10 Dec | Courses from your school (FR-115, migration 0015, dashboard D-14). Individual sign-up with a family link instead of SMS, behind the `individual_signup` setting (migration 0016). Skill Labs v2: Circuits bench |
| 11 Dec | **Electronics bench (Skill Labs v3), stages A and B:** a circuit simulator (breadboard, nodal analysis, 7400-series logic, bench supply, two multimeters, IC tester, damage and faults) and a landscape bench with pan, zoom, parts box, wires and instruments; lab sheets for Ohm's law, resistor pairs, LED resistor, faulty chip, truth tables, half adder and NAND-only gates (TC-BENCH-01–14). Checked by hand on the emulator. Repository tidy-up: old game copies and prototypes moved to `archive/`, design sources moved to `design/game/sources/`, papers indexed. Fix: the result reads value picks in play order (run, then `seq`), so a changed pick always counts (TC-GAME-11 was flaky) |

Work from 9 Dec on is in the working tree and not yet committed.

## Open (11 Dec 2026)

- Electronics bench stages C (oscilloscope, function generator, 555, counters, sheets 4, 9 and 10, Open bench) and D (screen-reader placing, save and restore).
- V1 simulation (`SCIENTIFIC_BASIS.md` §5): the FYP-1 feasibility experiment, not yet run.
- Subscriptions (FR-108) and SMS one-time codes are not built. FR-115 and individual sign-up still need the supervisor's OK.
