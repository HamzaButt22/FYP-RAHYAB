// Valley Explorer -> the app's event contract. Pure TypeScript: tested with `pnpm test`.
//
// Valley Explorer records its own, richer events (src/game/valley/contract/events.ts). The app's server reads
// only the agreed envelope events (contract.ts EVENT_TYPES), so every Valley event that carries evidence is
// turned into one or more of those here, and nothing else leaves the phone:
//
//   interests  ROUTE_CHOICE (caravan road), ACTIVITY_CHOICE (workshop bench, park task), ROLE_SELECTED and
//              ROLE_CHANGED (park role)  ->  choice_made { pair, picked }, one per option passed over
//              (picks.ts), so the server's interest scorer counts them like any other forced choice.
//   abilities  ITEM_PRESENTED / ITEM_RESPONSE / HINT_USED of the four puzzle levels (not the practice item)
//              ->  task_item_presented / task_result / task_action, with the item registered on the server.
//   closing    REFLECTION_RESPONSE  ->  reflection.
//
// Not sent, on purpose: the Big Five journal answers (the app has no event for personality and the ethics plan
// collects nothing it will not use; the game deletes them from the phone when the journey ends), practice
// items, the player's movement and every lifecycle event (the app's own host sends pause, resume and quit).

import type { GameEvent, JsonObject, TaskFamily } from './contract.ts';
import { RIASEC_CONFIG } from './valley/core/riasec/scoring.ts';
import { PARK_TASKS, WORKSHOP_TASKS } from './valley/core/tasks.ts';
import { isRiasec, pairsFromPick, type RiasecCode } from './picks.ts';

/** The part of a Valley event the bridge reads (Valley's AssessmentEvent has more). */
export interface ValleyEventLike {
  event_type: string;
  level_id: string;
  event_data: Record<string, unknown>;
}

/** Item ids of the choice moments (each is one `item` row on the server, kind 'choice', construct 'interests'). */
export const VALLEY_CHOICE_ITEMS = {
  caravan: 'valley_caravan',
  workshop: 'valley_workshop',
  parkTask: 'valley_park_task',
  parkRole: 'valley_park_role',
} as const;

/** Valley's puzzle families -> the app's task families. */
export const VALLEY_FAMILY: Record<string, TaskFamily> = {
  planning_numerical: 'PLN',
  spatial: 'SPA',
  abstract: 'ABS',
  logical: 'LOG',
};

/** The scored puzzle items (practice items are never sent), by the app's task family. */
export const VALLEY_TASK_ITEMS: Record<string, readonly string[]> = {
  PLN: ['wo1', 'wo2', 'wo3', 'wo4', 'wo5', 'wo6'],
  SPA: ['mr1', 'mr2', 'mr3', 'mr4', 'mr5', 'mr6'],
  ABS: ['pg1', 'pg2', 'pg3', 'pg4', 'pg5', 'pg6'],
  LOG: ['vl1', 'vl2', 'vl3', 'vl4', 'vl5', 'vl6'],
};

/** Every item id this bridge can send, as the server must list them. */
export function valleyItemIds(): string[] {
  return [
    ...Object.values(VALLEY_CHOICE_ITEMS),
    ...Object.values(VALLEY_TASK_ITEMS).flatMap((ids) => ids.map(taskItemId)),
  ];
}

export const taskItemId = (valleyId: string): string => `valley_${valleyId}`;

/** The interest type a Valley activity stands for (each task is weighted to exactly one type). */
export function typeOfTask(taskId: string): RiasecCode | null {
  const weights = RIASEC_CONFIG.tasks[taskId];
  if (!weights) return null;
  let best: RiasecCode | null = null;
  let top = 0;
  for (const [code, w] of Object.entries(weights)) {
    if (isRiasec(code) && (w ?? 0) > top) {
      best = code;
      top = w ?? 0;
    }
  }
  return best;
}

const typesOf = (taskIds: readonly string[]): RiasecCode[] =>
  taskIds.map(typeOfTask).filter((t): t is RiasecCode => t !== null);

const WORKSHOP_TYPES = typesOf(WORKSHOP_TASKS.map((t) => t.id));
const PARK_TYPES = typesOf(PARK_TASKS.map((t) => t.id));
const ROLE_TYPES = Object.values(RIASEC_CONFIG.roles).filter(isRiasec);

function choices(itemId: string, picked: RiasecCode | null, offered: readonly RiasecCode[], extra: JsonObject): GameEvent[] {
  if (!picked) return [];
  return pairsFromPick(picked, offered).map(({ pair }) => ({
    type: 'choice_made' as const,
    itemId,
    data: { pair, picked, ...extra },
  }));
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The agreed events for one Valley event: none, one, or several. Never throws on odd data. */
export function valleyToGameEvents(e: ValleyEventLike): GameEvent[] {
  const d = e.event_data ?? {};
  switch (e.event_type) {
    case 'ROUTE_CHOICE': {
      const chosen = str(d.chosen); // null: "none of these roads"
      const offered = Array.isArray(d.offered) ? typesOf(d.offered.filter((x): x is string => typeof x === 'string')) : [];
      return choices(VALLEY_CHOICE_ITEMS.caravan, chosen ? typeOfTask(chosen) : null, offered, { stop: num(d.stop_index) ?? 0 });
    }
    case 'ACTIVITY_CHOICE': {
      if (d.via === 'road') return []; // the same pick as the ROUTE_CHOICE just before it: counted once
      const task = str(d.task_id);
      const picked = task ? typeOfTask(task) : null;
      if (e.level_id === 'career_workshop') return choices(VALLEY_CHOICE_ITEMS.workshop, picked, WORKSHOP_TYPES, {});
      if (e.level_id === 'park_mission') return choices(VALLEY_CHOICE_ITEMS.parkTask, picked, PARK_TYPES, {});
      return [];
    }
    case 'ROLE_SELECTED': {
      const role = str(d.role);
      const picked = role ? RIASEC_CONFIG.roles[role] : undefined;
      return choices(VALLEY_CHOICE_ITEMS.parkRole, isRiasec(picked) ? picked : null, ROLE_TYPES, {});
    }
    case 'ROLE_CHANGED': {
      // Swapping one role for another is a direct choice between exactly those two.
      const now = str(d.role);
      const before = str(d.previous_role);
      const picked = now ? RIASEC_CONFIG.roles[now] : undefined;
      const passed = before ? RIASEC_CONFIG.roles[before] : undefined;
      return choices(VALLEY_CHOICE_ITEMS.parkRole, isRiasec(picked) ? picked : null, isRiasec(passed) ? [passed] : [], {});
    }
    case 'ITEM_PRESENTED':
    case 'ITEM_RESPONSE':
    case 'HINT_USED': {
      if (d.practice === true) return [];
      const id = str(d.item_id);
      const family = VALLEY_FAMILY[str(d.family) ?? ''];
      if (!id || !family || !(VALLEY_TASK_ITEMS[family] ?? []).includes(id)) return [];
      const itemId = taskItemId(id);
      if (e.event_type === 'ITEM_PRESENTED') {
        return [{ type: 'task_item_presented', itemId, data: { family, difficulty: num(d.difficulty) ?? 0 } }];
      }
      if (e.event_type === 'HINT_USED') {
        return [{ type: 'task_action', itemId, data: { family, action: 'hint' } }];
      }
      return [
        {
          type: 'task_result',
          itemId,
          data: {
            family,
            correct: d.correct === true,
            skipped: d.skipped === true,
            attempt: num(d.attempt) ?? 1,
            hints_used: num(d.hints_used) ?? 0,
            response_time_ms: num(d.response_time_ms) ?? 0,
          },
        },
      ];
    }
    case 'REFLECTION_RESPONSE': {
      const q = str(d.question_id);
      const a = str(d.answer);
      return q && a ? [{ type: 'reflection', data: { question_id: q.slice(0, 64), answer: a.slice(0, 64) } }] : [];
    }
    default:
      return [];
  }
}
