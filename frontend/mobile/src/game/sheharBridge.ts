// Naya Shehar (G3) -> the app's event contract. Pure TypeScript: tested with `pnpm test`.
//
// Naya Shehar records four kinds of evidence (shehar/assessment/types.ts). Each maps to one agreed envelope
// event, with the item registered on the server (database/seed/dev_seed.sql):
//
//   choice_made     a forced choice between two activities  ->  choice_made { pair, picked }   item shehar_<scenario>
//                   (its 30 choices show all 15 interest pairs twice, the schedule the server's scorer expects)
//   plan_committed  the week planner's top 3 of 6            ->  plan_committed { offered, ranked }  item shehar_<set>
//   reaction        "how was it?" after an activity          ->  reaction { type, value }    item shehar_rx_<activity>
//   task_result     one ability puzzle                       ->  task_result { family, correct, ... }  item shehar_<puzzle>
//
// The planner ranking is sent as its own event, not turned into extra forced-choice pairs: the scorer's
// consistency check compares the two showings of each pair, and planner picks would blur it.
// Not sent: the avatar and nickname, the town, practice items, settings.

import type { GameEvent } from './contract.ts';
import { canonicalPair, isRiasec } from './picks.ts';
import type { AssessmentEvent } from './shehar/assessment/types.ts';
import { CHOICE_SCENARIOS } from './shehar/game/content/choices.ts';
import { PLANNER_SETS } from './shehar/game/content/planner.ts';
import { ALL_PUZZLES } from './shehar/assessment/abilities/bank/index.ts';

const P = 'shehar_';

export function sheharToGameEvents(e: AssessmentEvent): GameEvent[] {
  switch (e?.type) {
    case 'choice_made': {
      const [a, b] = e.presented ?? [];
      const pair = isRiasec(a) && isRiasec(b) ? canonicalPair(a, b) : null;
      if (!pair || !isRiasec(e.chosen) || (e.chosen !== a && e.chosen !== b)) return [];
      return [{ type: 'choice_made', itemId: P + e.itemId, data: { pair, picked: e.chosen, week: e.week } }];
    }
    case 'plan_committed':
      return [
        {
          type: 'plan_committed',
          itemId: P + e.itemId,
          data: { offered: e.offered.filter(isRiasec).join(''), ranked: e.ranked.filter(isRiasec).join(''), week: e.week },
        },
      ];
    case 'reaction':
      if (!isRiasec(e.category)) return [];
      return [{ type: 'reaction', itemId: `${P}rx_${e.itemId}`, data: { type: e.category, value: e.value, week: e.week } }];
    case 'task_result':
      return [
        {
          type: 'task_result',
          itemId: P + e.itemId,
          data: { family: e.family, correct: e.firstAttemptCorrect, solved: e.solved, attempt: e.attempts, level: e.level, week: e.week },
        },
      ];
    default:
      return [];
  }
}

export interface SeedItem {
  id: string;
  kind: 'choice' | 'planner_option' | 'reaction' | 'task_item';
  construct: string;
}

/** Every item this bridge can send, as the server's `item` table must list them. */
export function sheharItems(): SeedItem[] {
  const activities = PLANNER_SETS.flatMap((s) => s.activities);
  return [
    ...CHOICE_SCENARIOS.map((c) => ({ id: P + c.id, kind: 'choice' as const, construct: 'interests' })),
    ...PLANNER_SETS.map((s) => ({ id: P + s.id, kind: 'planner_option' as const, construct: 'interests' })),
    ...[...CHOICE_SCENARIOS.map((c) => c.id), ...activities.map((a) => a.id)].map((id) => ({
      id: `${P}rx_${id}`,
      kind: 'reaction' as const,
      construct: 'interests',
    })),
    ...ALL_PUZZLES.filter((p) => !p.practice).map((p) => ({
      id: P + p.id,
      kind: 'task_item' as const,
      construct: `aptitude:${p.family}`,
    })),
  ];
}
