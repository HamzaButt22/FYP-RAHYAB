/// <reference types="node" />
// Run with `pnpm test`. Naya Shehar (G3) events -> the app's agreed events.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { eventProblems } from './rules.ts';
import { sheharItems, sheharToGameEvents } from './sheharBridge.ts';
import { CHOICE_SCENARIOS } from './shehar/game/content/choices.ts';
import { ALL_PUZZLES } from './shehar/assessment/abilities/bank/index.ts';
import type { AssessmentEvent } from './shehar/assessment/types.ts';

const choice: AssessmentEvent = { type: 'choice_made', itemId: 'FC-W1-01', week: 1, presented: ['S', 'R'], chosen: 'S' };

test('a forced choice becomes one choice_made with the pair in R-I-A-S-E-C order', () => {
  assert.deepEqual(sheharToGameEvents(choice), [
    { type: 'choice_made', itemId: 'shehar_FC-W1-01', data: { pair: 'R-S', picked: 'S', week: 1 } },
  ]);
});

test('the planner ranking, reactions and puzzles keep their own event types', () => {
  assert.deepEqual(
    sheharToGameEvents({ type: 'plan_committed', itemId: 'PLAN-W2', week: 2, offered: ['R', 'I', 'A', 'S', 'E', 'C'], ranked: ['I', 'S', 'R'] }),
    [{ type: 'plan_committed', itemId: 'shehar_PLAN-W2', data: { offered: 'RIASEC', ranked: 'ISR', week: 2 } }],
  );
  assert.deepEqual(
    sheharToGameEvents({ type: 'reaction', itemId: 'FC-W1-01', week: 1, category: 'S', value: 'loved' }),
    [{ type: 'reaction', itemId: 'shehar_rx_FC-W1-01', data: { type: 'S', value: 'loved', week: 1 } }],
  );
  const p = ALL_PUZZLES[0];
  assert.deepEqual(
    sheharToGameEvents({ type: 'task_result', itemId: p.id, week: 3, family: p.family, level: p.level, firstAttemptCorrect: true, solved: true, attempts: 1 }),
    [{ type: 'task_result', itemId: `shehar_${p.id}`, data: { family: p.family, correct: true, solved: true, attempt: 1, level: p.level, week: 3 } }],
  );
});

test('every event it makes passes the app contract checks', () => {
  for (const sc of CHOICE_SCENARIOS) {
    const [a, b] = sc.options.map((o) => o.category);
    for (const ev of sheharToGameEvents({ type: 'choice_made', itemId: sc.id, week: sc.week, presented: [a, b], chosen: b })) {
      assert.deepEqual(eventProblems(ev), [], sc.id);
    }
  }
});

test('the 30 scored choices show every interest pair exactly twice (the scorer needs both showings)', () => {
  const pairs = new Map<string, number>();
  for (const sc of CHOICE_SCENARIOS) {
    const [a, b] = sc.options.map((o) => o.category);
    const [ev] = sheharToGameEvents({ type: 'choice_made', itemId: sc.id, week: sc.week, presented: [a, b], chosen: a });
    const pair = String(ev.data?.pair);
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  assert.equal(CHOICE_SCENARIOS.length, 30);
  assert.equal(pairs.size, 15);
  assert.ok([...pairs.values()].every((n) => n === 2));
});

test('every item it can send is registered in the dev seed, with a unique id', () => {
  const seed = readFileSync(new URL('../../../../database/seed/dev_seed.sql', import.meta.url), 'utf8');
  const items = sheharItems();
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  assert.ok(items.length >= 30 + 4 + 96);
  for (const item of items) {
    assert.ok(seed.includes(`('${item.id}', '${item.kind}', '${item.construct}'`), `missing seed row for ${item.id}`);
  }
});

test('odd events give nothing and never throw', () => {
  assert.deepEqual(sheharToGameEvents({ ...choice, chosen: 'X' } as unknown as AssessmentEvent), []);
  assert.deepEqual(sheharToGameEvents({ type: 'unknown' } as unknown as AssessmentEvent), []);
});
