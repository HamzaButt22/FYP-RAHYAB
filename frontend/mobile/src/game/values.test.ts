/// <reference types="node" />
// Run with `pnpm test`. Value moments (FR-92): which dilemmas a week still needs, the picks kept on the phone,
// and the values picked every time (the same rule as backend/scoring/src/rahyaab_scoring/values.py).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import type { Envelope } from './run.ts';
import { chosenValues, loadValuePicks, pendingDilemmas, valueSink, type WorkValuesData } from './values.ts';

const source = readFileSync(new URL('../../../../design/game/frameworks/work_values.json', import.meta.url), 'utf8');
const bundled = readFileSync(new URL('./work_values.json', import.meta.url), 'utf8');
const DATA = JSON.parse(bundled) as WorkValuesData;

function memoryKv() {
  const m = new Map<string, unknown>();
  return { get: <T,>(k: string) => (m.has(k) ? (m.get(k) as T) : null), set: (k: string, v: unknown) => void m.set(k, v) };
}
const event = (event_type: string, more: Partial<Envelope> = {}) =>
  ({ event_type, week: 2, practice: false, a11y_mode: false, seq: 0, ...more }) as unknown as Envelope;

test('the app carries an up-to-date copy of work_values.json (run `pnpm streams` after changing it)', () => {
  assert.equal(bundled, source);
});

test('TC-GAME-11 each scored week asks only the dilemmas it still needs; the prologue asks none', () => {
  assert.deepEqual(pendingDilemmas(DATA, 2, {}).map((d) => d.id), ['team_lead', 'fair_coach']);
  assert.deepEqual(pendingDilemmas(DATA, 2, { team_lead: 'recognition' }).map((d) => d.id), ['fair_coach']);
  assert.deepEqual(pendingDilemmas(DATA, 0, {}), []);
  assert.deepEqual(pendingDilemmas(DATA, 5, {}), []); // the extra week has none
  const all = [1, 2, 3, 4].flatMap((w) => pendingDilemmas(DATA, w, {}));
  assert.equal(all.length, DATA.dilemmas.length); // every dilemma belongs to one week
});

test('TC-GAME-11 the phone keeps the last pick per dilemma for each student, never practice ones', () => {
  const kv = memoryKv();
  const passed: Envelope[] = [];
  const sink = valueSink({ add: (e) => passed.push(e) }, kv, 'stu-1');
  sink.add(event('value_choice', { data: { dilemma_id: 'team_lead', picked: 'recognition' } }));
  sink.add(event('value_choice', { data: { dilemma_id: 'team_lead', picked: 'independence' } }));
  sink.add(event('value_choice', { practice: true, data: { dilemma_id: 'credit', picked: 'support' } }));
  sink.add(event('choice_made', { data: { pair: 'R-S', picked: 'R' } }));
  assert.equal(passed.length, 4); // every event still goes to the outbox
  assert.deepEqual(loadValuePicks(kv, 'stu-1'), { team_lead: 'independence' });
  assert.deepEqual(loadValuePicks(kv, 'stu-2'), {});
});

test('TC-GAME-11 a value is named only when picked every time, at most two, as on the server', () => {
  const picks = {
    weekend_job: 'relationships',
    stall_profit: 'relationships',
    team_lead: 'independence',
    own_way: 'independence',
    fair_coach: 'support',
    credit: 'recognition',
  };
  assert.deepEqual(chosenValues(picks, DATA), ['independence', 'relationships']); // backend tests/test_values.py
  assert.deepEqual(chosenValues({}, DATA), []);
  assert.deepEqual(chosenValues({ weekend_job: 'relationships', credit: 'astronaut' }, DATA), []);
});
