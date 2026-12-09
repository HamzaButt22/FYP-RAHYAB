import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cueForEvent } from './cues.ts';

const ev = (event_type: string, event_data: Record<string, unknown> = {}) => ({ event_type, event_data }) as Parameters<typeof cueForEvent>[0];

test('every interest choice gets the same cue, whatever was chosen', () => {
  const a = cueForEvent(ev('ACTIVITY_CHOICE', { task_id: 't1', selected: 'R' }));
  const b = cueForEvent(ev('ACTIVITY_CHOICE', { task_id: 't1', selected: 'S' }));
  const r = cueForEvent(ev('ROUTE_CHOICE', { chosen: 'I' }));
  assert.deepEqual(a, b);
  assert.deepEqual(a, r);
  assert.equal(a?.celebrate, false);
});

test('a puzzle answer sounds the same whether it is right or wrong', () => {
  const right = cueForEvent(ev('ITEM_RESPONSE', { correct: true, practice: false }));
  const wrong = cueForEvent(ev('ITEM_RESPONSE', { correct: false, practice: false }));
  assert.deepEqual(right, wrong);
  assert.equal(right?.sound, 'attempt');
  assert.equal(right?.coinBump, true);
});

test('practice items earn no coin bump', () => {
  assert.equal(cueForEvent(ev('ITEM_RESPONSE', { correct: true, practice: true }))?.coinBump, false);
});

test('finishing a stop celebrates; housekeeping events are silent', () => {
  assert.deepEqual(cueForEvent(ev('LEVEL_COMPLETE')), { sound: 'stop_complete', coinBump: true, celebrate: true });
  assert.equal(cueForEvent(ev('ACTIVITY_END'))?.sound, 'coin');
  for (const t of ['SESSION_START', 'GAME_PAUSED', 'LEVEL_EXIT', 'ITEM_PRESENTED', 'HINT_USED', 'EXPLORATION']) assert.equal(cueForEvent(ev(t)), null, t);
});
