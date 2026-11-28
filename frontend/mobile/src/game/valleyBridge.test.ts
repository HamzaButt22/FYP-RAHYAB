/// <reference types="node" />
// Run with `pnpm test`. Valley Explorer events -> the agreed events (valleyBridge.ts), and that every item
// the bridge can send is listed on the server (database/seed/dev_seed.sql).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { EVENT_TYPES } from './contract.ts';
import { eventProblems } from './rules.ts';
import {
  VALLEY_TASK_ITEMS,
  typeOfTask,
  valleyItemIds,
  valleyToGameEvents,
  type ValleyEventLike,
} from './valleyBridge.ts';
import { ALL_TASKS, CARAVAN_TASKS } from './valley/core/tasks.ts';

const ev = (event_type: string, level_id: string, event_data: Record<string, unknown>): ValleyEventLike => ({
  event_type,
  level_id,
  event_data,
});

test('every Valley activity stands for exactly one interest type, and all six types exist', () => {
  const types = new Set<string>();
  for (const id of Object.keys(ALL_TASKS)) {
    const t = typeOfTask(id);
    assert.ok(t, `${id} has no interest type`);
    types.add(t);
  }
  assert.deepEqual([...types].sort(), ['A', 'C', 'E', 'I', 'R', 'S']);
  assert.equal(typeOfTask('not_a_task'), null);
});

test('a caravan road becomes one choice_made per road passed over', () => {
  const [a, b, c] = CARAVAN_TASKS.slice(0, 3).map((t) => t.id);
  const out = valleyToGameEvents(ev('ROUTE_CHOICE', 'crossroads_caravan', { stop_index: 4, offered: [a, b, c], chosen: b, position: 1 }));
  assert.equal(out.length, 2);
  for (const e of out) {
    assert.equal(e.type, 'choice_made');
    assert.equal(e.itemId, 'valley_caravan');
    assert.equal(e.data?.picked, typeOfTask(b));
    assert.ok(String(e.data?.pair).includes(String(typeOfTask(b))));
    assert.deepEqual(eventProblems(e), []);
  }
  const pairs = out.map((e) => e.data?.pair);
  assert.equal(new Set(pairs).size, 2);
});

test('"none of these roads" and the road pick echoed as an activity choice send nothing extra', () => {
  const [a, b, c] = CARAVAN_TASKS.slice(0, 3).map((t) => t.id);
  assert.deepEqual(valleyToGameEvents(ev('ROUTE_CHOICE', 'crossroads_caravan', { stop_index: 0, offered: [a, b, c], chosen: null, position: null })), []);
  assert.deepEqual(valleyToGameEvents(ev('ACTIVITY_CHOICE', 'crossroads_caravan', { task_id: a, selected: true, via: 'road' })), []);
});

test('a workshop bench and a park task are picks out of all six types', () => {
  const w = valleyToGameEvents(ev('ACTIVITY_CHOICE', 'career_workshop', { task_id: 'repair_pump', selected: true }));
  assert.equal(w.length, 5);
  assert.ok(w.every((e) => e.itemId === 'valley_workshop' && e.data?.picked === 'R'));
  const p = valleyToGameEvents(ev('ACTIVITY_CHOICE', 'park_mission', { task_id: 'park_design', selected: true }));
  assert.equal(p.length, 5);
  assert.ok(p.every((e) => e.itemId === 'valley_park_task' && e.data?.picked === 'A'));
  assert.deepEqual(valleyToGameEvents(ev('ACTIVITY_CHOICE', 'career_workshop', { task_id: 'nope' })), []);
});

test('a park role is a pick of six; changing role is one pair between the two roles', () => {
  const sel = valleyToGameEvents(ev('ROLE_SELECTED', 'park_mission', { role: 'helper', phase: 0 }));
  assert.equal(sel.length, 5);
  assert.ok(sel.every((e) => e.data?.picked === 'S' && e.itemId === 'valley_park_role'));
  const chg = valleyToGameEvents(ev('ROLE_CHANGED', 'park_mission', { role: 'builder', previous_role: 'helper', phase: 1 }));
  assert.deepEqual(chg.map((e) => e.data), [{ pair: 'R-S', picked: 'R' }]);
});

test('puzzle items: scored ones are sent as task events, practice ones never', () => {
  const shown = valleyToGameEvents(ev('ITEM_PRESENTED', 'map_room', { item_id: 'mr2', family: 'spatial', practice: false, difficulty: 2 }));
  assert.deepEqual(shown, [{ type: 'task_item_presented', itemId: 'valley_mr2', data: { family: 'SPA', difficulty: 2 } }]);
  const done = valleyToGameEvents(
    ev('ITEM_RESPONSE', 'map_room', { item_id: 'mr2', family: 'spatial', practice: false, correct: true, attempt: 1, hints_used: 1, response_time_ms: 5400, response: [1, 2] })
  );
  assert.equal(done[0].type, 'task_result');
  assert.equal(done[0].data?.correct, true);
  assert.equal('response' in (done[0].data ?? {}), false); // the raw answer stays on the phone
  assert.deepEqual(eventProblems(done[0]), []);
  const hint = valleyToGameEvents(ev('HINT_USED', 'vault_locks', { item_id: 'vl3', family: 'logical', practice: false }));
  assert.equal(hint[0].type, 'task_action');
  assert.deepEqual(valleyToGameEvents(ev('ITEM_PRESENTED', 'map_room', { item_id: 'mr_practice', family: 'spatial', practice: true })), []);
  assert.deepEqual(valleyToGameEvents(ev('ITEM_RESPONSE', 'map_room', { item_id: 'zz9', family: 'spatial', practice: false })), []);
});

test('the Big Five journal and lifecycle events never leave the phone; reflection does', () => {
  for (const t of ['BIG5_RESPONSE', 'LEVEL_START', 'LEVEL_COMPLETE', 'GAME_PAUSED', 'EXPLORATION', 'SESSION_START']) {
    assert.deepEqual(valleyToGameEvents(ev(t, 'journey', { item_id: 'x', answer: 4 })), [], t);
  }
  const r = valleyToGameEvents(ev('REFLECTION_RESPONSE', 'journey', { question_id: 'favourite', answer: 'helping' }));
  assert.deepEqual(r, [{ type: 'reflection', data: { question_id: 'favourite', answer: 'helping' } }]);
});

test('odd data never throws', () => {
  assert.deepEqual(valleyToGameEvents(ev('ROUTE_CHOICE', 'crossroads_caravan', {})), []);
  assert.deepEqual(valleyToGameEvents(ev('ROLE_SELECTED', 'park_mission', { role: 42 })), []);
  assert.deepEqual(valleyToGameEvents(ev('REFLECTION_RESPONSE', 'journey', { question_id: 7 })), []);
});

test('every event type the bridge produces is an agreed type, and every item is on the server', () => {
  const sql = readFileSync(new URL('../../../../database/seed/dev_seed.sql', import.meta.url), 'utf8');
  for (const id of valleyItemIds()) assert.ok(sql.includes(`'${id}'`), `${id} is not in database/seed/dev_seed.sql`);
  for (const t of ['choice_made', 'task_item_presented', 'task_action', 'task_result', 'reflection']) {
    assert.ok((EVENT_TYPES as readonly string[]).includes(t));
  }
  assert.equal(Object.values(VALLEY_TASK_ITEMS).flat().length, 24);
});
