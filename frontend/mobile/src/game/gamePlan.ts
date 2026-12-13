// The week plan with the three full games (replaces the sample plan as the app's active plan).
//
// Week 0 is the prologue, practice, never scored (FR-14): the sample Ink story, then Naya Shehar's own
// prologue (a short tour of the town with a practice choice and two practice puzzles).
// Weeks 1-4 each play a part of Valley Explorer, a part of Apna Mela, then that week of Naya Shehar:
//
//   week   Valley Explorer (stops finished in all)           Apna Mela (festival days)   Naya Shehar
//   1      3: the gate, Crossroads Caravan, Workshop Orders  day 1                       week 1 (spring)
//   2      5: + The Makers' Workshop, The Map Room           days 2-3                    week 2
//   3      7: + The Pattern Gate, Riverside Park Day         day 4                       week 3
//   4      all 9 (+ The Vault Locks) and the reflection      day 5                       week 4
//
// Each game saves its own place, so a step carries on where the last one stopped. Naya Shehar's 30 forced
// choices show every interest pair twice over the four weeks (the schedule the server's scorer expects).

import type { WeekPlan } from './weekLoop.ts';

const VALLEY = 'valley-explorer';
const MELA = 'apna-mela';
const SHEHAR = 'naya-shehar';

export const GAME_PLAN: WeekPlan = {
  id: 'rahyaab-games-2026.12.0',
  minutesPerStep: 12,
  weeks: [
    {
      week: 0,
      practice: true,
      steps: [
        { id: 'w0s1', module: 'ink-story', params: { story: 'sample', knot: 'prologue' } },
        { id: 'w0s2', module: SHEHAR, params: { week: 0 } },
      ],
    },
    {
      week: 1,
      practice: false,
      steps: [
        { id: 'w1s1', module: VALLEY, params: { stopAfterLevel: 3 } },
        { id: 'w1s2', module: MELA, params: { untilDay: 1 } },
        { id: 'w1s3', module: SHEHAR, params: { week: 1 } },
      ],
    },
    {
      week: 2,
      practice: false,
      steps: [
        { id: 'w2s1', module: VALLEY, params: { stopAfterLevel: 5 } },
        { id: 'w2s2', module: MELA, params: { untilDay: 3 } },
        { id: 'w2s3', module: SHEHAR, params: { week: 2 } },
      ],
    },
    {
      week: 3,
      practice: false,
      steps: [
        { id: 'w3s1', module: VALLEY, params: { stopAfterLevel: 7 } },
        { id: 'w3s2', module: MELA, params: { untilDay: 4 } },
        { id: 'w3s3', module: SHEHAR, params: { week: 3 } },
      ],
    },
    {
      week: 4,
      practice: false,
      steps: [
        { id: 'w4s1', module: VALLEY, params: { untilReflection: true } },
        { id: 'w4s2', module: MELA, params: { untilDay: 5 } },
        { id: 'w4s3', module: SHEHAR, params: { week: 4 } },
      ],
    },
  ],
};

/** The games a plan's scored weeks play, each once, in the order they first come (Explore's games card). */
export function activeGames(plan: WeekPlan): string[] {
  const seen: string[] = [];
  for (const w of plan.weeks) {
    if (w.practice) continue;
    for (const s of w.steps) if (!seen.includes(s.module)) seen.push(s.module);
  }
  return seen;
}
