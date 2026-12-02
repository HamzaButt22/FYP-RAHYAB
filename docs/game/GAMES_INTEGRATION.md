# Valley Explorer and Apna Mela inside Rahyaab

The two full games replace the sample game data. The prologue (week 0) is unchanged. The original game
folders (`G1 valley-explorer`, `G2 apna-mela-mobile`, the design folders) and `archive/` were not touched:
the app holds adapted copies.

## Where things are (`frontend/mobile`)
| What | Where |
|---|---|
| Valley Explorer (adapted copy of G1 `src/valley`) | `src/game/valley/` |
| Apna Mela (adapted copy of G2 `src/`), host shell `MelaGame.tsx` | `src/game/mela/`, assets in `assets/mela/` |
| Modules (contract 2.1.0, immersive) | `src/game/modules/valleyExplorer.tsx`, `melaGame.tsx` |
| Game events -> agreed events | `src/game/valleyBridge.ts`, `melaBridge.ts`, `picks.ts` |
| Encrypted per-student game storage | `src/game/localStore.ts` (+ `SqliteKv.keys/remove/setMany`) |
| Active week plan | `src/game/gamePlan.ts` (`progress.ts` ACTIVE_PLAN); `samplePlan.ts` kept for the game lab |
| Server items | `database/seed/dev_seed.sql` (valley_*, mela_* rows) |

## Week plan
Week 1: Valley stops 1-3 + Mela day 1. Week 2: stops 1-5 + days 2-3. Week 3: stops 1-7 + day 4.
Week 4: the whole journey with the closing reflection + day 5. Each game saves its place, so steps continue.

## How selections reach the results
A pick among N shown options becomes N-1 forced-choice pairs (`choice_made {pair, picked}`), the form the
interest scorer reads. Valley's puzzle items become `task_item_presented` / `task_action` / `task_result`.
Everything goes through `host.emit` into the app's encrypted outbox. Items must exist in the `item` table of
the content version (seed updated).

## Privacy decisions
- Games' own AsyncStorage / upload sink removed; their state lives in the encrypted kv under an opaque scope.
- Not sent: Big Five answers, diary, nicknames, avatars, hearts ratings, movement. Mela runs with research
  notes off; Valley deletes its journal answers when the journey ends.
- The games' own result screens (Valley Results, Mela reveal/results, menu, consent, "delete my data") are
  not used: the app shows the results.

## Native packages
`expo-audio`, `expo-haptics` and `expo-screen-orientation` are optional (loaded in try/catch). Without them
the games run silent / without vibration / without the landscape lock. To enable: `pnpm add expo-audio
expo-haptics expo-screen-orientation`, commit the regenerated lockfile, rebuild the dev client once.
Mela's `expo-image` use was replaced by React Native's `Image` (`mela/ui/image.tsx`).

## Verified here / not verified
Verified: `node --test` (all game, bridge, plan, store tests; only `story/runner.test.ts` fails because
`inkjs` is not installed in this sandbox, as on the base branch); tsc on the pure files.
Not verifiable in this sandbox (no network, no node_modules): full `tsc`, eslint, Expo/Android build and
on-device play. Run `pnpm install && pnpm typecheck && pnpm lint && pnpm test`, then `pnpm android`.
