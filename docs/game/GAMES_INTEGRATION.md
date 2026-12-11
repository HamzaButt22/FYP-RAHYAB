# Valley Explorer, Apna Mela and Naya Shehar inside Rahyaab

The three full games replace the sample game data. The original game folders (now in `archive/games/`: `archive/games/G1-valley-explorer`,
`archive/games/G2-apna-mela-mobile`, `archive/games/G3-naya-shehar`, the design folders) and `archive/` were not touched: the app holds
adapted copies.

## Where things are (`frontend/mobile`)
| What | Where |
|---|---|
| Valley Explorer (adapted copy of G1 `src/valley`) | `src/game/valley/` |
| Apna Mela (adapted copy of G2 `src/`), host shell `MelaGame.tsx` | `src/game/mela/`, assets in `assets/mela/` |
| Naya Shehar (adapted copy of G3 `src/` without `app/`, sync and SQLite), its hosted screens | `src/game/shehar/`, `shehar/routes/`, sounds in `assets/shehar/` |
| Modules (contract 2.1.0, immersive) | `src/game/modules/valleyExplorer.tsx`, `melaGame.tsx`, `nayaShehar.tsx` |
| Game events -> agreed events | `src/game/valleyBridge.ts`, `melaBridge.ts`, `sheharBridge.ts`, `picks.ts` |
| Encrypted per-student game storage | `src/game/localStore.ts` (+ `SqliteKv.keys/remove/setMany`) |
| Active week plan | `src/game/gamePlan.ts` (`progress.ts` ACTIVE_PLAN); `samplePlan.ts` kept for the game lab |
| Server items | `database/seed/dev_seed.sql` (valley_*, mela_*, shehar_* rows) |

## Week plan
Week 0 (practice): the Ink prologue, then Naya Shehar's prologue. Week 1: Valley stops 1-3 + Mela day 1 +
Naya Shehar week 1. Week 2: stops 1-5 + days 2-3 + week 2. Week 3: stops 1-7 + day 4 + week 3. Week 4: the whole
journey with the closing reflection + day 5 + week 4. Each game saves its place, so steps continue. A scored
week takes about 40 minutes (Naya Shehar about 15-20 of them).

## How selections reach the results
A pick among N shown options becomes N-1 forced-choice pairs (`choice_made {pair, picked}`), the form the
interest scorer reads. Valley's puzzle items become `task_item_presented` / `task_action` / `task_result`.
Naya Shehar's 30 forced choices show all 15 interest pairs twice (one `choice_made` each); its planner sends
`plan_committed`, its reactions `reaction`, its 96 puzzles `task_result`. Inside the app its weeks open when the
week loop gets there (its own 7-day gap is set to 0); a student who started before it was added catches up
one game week per step.
Everything goes through `host.emit` into the app's encrypted outbox. Items must exist in the `item` table of
the content version (seed updated).

What the top 3 uses (`backend/api/.../routers/results.py`, scored runs only, never practice or accessible mode):
- **interests (55%)**: every game's `choice_made`, pooled (the prologue story, Valley, Mela, Naya Shehar);
- **puzzles (35%)**: Valley's and Naya Shehar's `task_result`, per ability family, first try only, a family
  counted from 4 puzzles (`rahyaab_scoring/abilities.py`: Rasch EAP on the designers' difficulty estimates,
  provisional until the M2 model is calibrated on pilot data); the reason names the families at or above average;
- **marks (10%)**: the optional marks on S-05, for the subjects each path lists in scoring.json `marks_subjects`.
Missing parts are dropped and the rest reweighted. Reactions and the planner ranking are stored for M1 but not
used yet.

## Privacy decisions
- Games' own AsyncStorage / upload sink removed; their state lives in the encrypted kv under an opaque scope.
- Not sent: Big Five answers, diary, nicknames, avatars, hearts ratings, movement. Mela runs with research
  notes off; Valley deletes its journal answers when the journey ends.
- The games' own result screens (Valley Results, Mela reveal/results, menu, consent, "delete my data") are
  not used: the app shows the results.
- Naya Shehar: its class join and dashboard sync are removed (the app's outbox sends the events); its settings,
  town map, menu and results screens are not hosted; the avatar and nickname it asks for stay on the phone.

## Native packages
`expo-audio`, `expo-haptics` and `expo-screen-orientation` are now dependencies of the app, and Naya Shehar
adds `react-native-reanimated` and `react-native-worklets` (its town animations). All are native code: rebuild
the dev client once (`pnpm android`). Naya Shehar's fonts (Baloo 2, Nunito) are mapped to the app's own fonts
(`shehar/ui/tokens.ts`).
Mela's `expo-image` use was replaced by React Native's `Image` (`mela/ui/image.tsx`).

## Verified here / not verified
Verified: `node --test` (all game, bridge, plan, store tests; only `story/runner.test.ts` fails because
`inkjs` is not installed in this sandbox, as on the base branch); tsc on the pure files.
Not verifiable in this sandbox (no network, no node_modules): full `tsc`, eslint, Expo/Android build and
on-device play. Run `pnpm install && pnpm typecheck && pnpm lint && pnpm test`, then `pnpm android`.

### Naya Shehar (Dec 2026)
Verified on this computer: `pnpm typecheck`, `pnpm lint` (no errors), `pnpm test` (125 tests, including
`sheharBridge.test.ts` and `sheharStore.test.ts`), the 184 `shehar_*` items loaded into the dev database.
G3's own Jest tests were not ported. On-device play: see the PR description.
