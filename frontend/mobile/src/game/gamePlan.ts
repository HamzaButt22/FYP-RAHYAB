// The week plan with the two full games (replaces the sample plan as the app's active plan).
//
// Week 0 is the prologue, unchanged: the sample Ink story, practice, never scored (FR-14).
// Weeks 1-4 each play a part of Valley Explorer and a part of Apna Mela:
//
//   week   Valley Explorer (stops finished in all)           Apna Mela (festival days)
//   1      3: the gate, Crossroads Caravan, Workshop Orders  day 1
//   2      5: + The Makers' Workshop, The Map Room           days 2-3
//   3      7: + The Pattern Gate, Riverside Park Day         day 4
//   4      all 9 (+ The Vault Locks) and the reflection      day 5
//
// Each game saves its own place, so a step carries on where the last one stopped.

import type { WeekPlan } from './weekLoop.ts';

const VALLEY = 'valley-explorer';
const MELA = 'apna-mela';

export const GAME_PLAN: WeekPlan = {
  id: 'rahyaab-games-2026.11.0',
  minutesPerStep: 12,
  weeks: [
    {
      week: 0,
      practice: true,
      steps: [{ id: 'w0s1', module: 'ink-story', params: { story: 'sample', knot: 'prologue' } }],
    },
    {
      week: 1,
      practice: false,
      steps: [
        { id: 'w1s1', module: VALLEY, params: { stopAfterLevel: 3 } },
        { id: 'w1s2', module: MELA, params: { untilDay: 1 } },
      ],
    },
    {
      week: 2,
      practice: false,
      steps: [
        { id: 'w2s1', module: VALLEY, params: { stopAfterLevel: 5 } },
        { id: 'w2s2', module: MELA, params: { untilDay: 3 } },
      ],
    },
    {
      week: 3,
      practice: false,
      steps: [
        { id: 'w3s1', module: VALLEY, params: { stopAfterLevel: 7 } },
        { id: 'w3s2', module: MELA, params: { untilDay: 4 } },
      ],
    },
    {
      week: 4,
      practice: false,
      steps: [
        { id: 'w4s1', module: VALLEY, params: { untilReflection: true } },
        { id: 'w4s2', module: MELA, params: { untilDay: 5 } },
      ],
    },
  ],
};
