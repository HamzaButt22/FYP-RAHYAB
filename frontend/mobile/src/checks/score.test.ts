import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { type CheckItem, type CheckPack, changeLine, itemsFor, scoreCheck } from './score.ts';

const load = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const en = load('../i18n/locales/en.json');
const PACKS: CheckPack[] = [load('./packs/pre_medical.json'), load('./packs/pre_engineering.json')];

const item = (id: string, depth: CheckItem['depth']): CheckItem => ({
  id, topic: 't', depth, question: 'Q', options: ['a', 'b', 'c'], answer: 0, why: 'W',
});
const nine = (['remember', 'understand', 'apply'] as const).flatMap((d) => [1, 2, 3].map((n) => item(`${d}${n}`, d)));

test('TC-CHECK-01 the score is the share right at each depth', () => {
  const answers = { remember1: 0, remember2: 0, remember3: 0, understand1: 0, understand2: 1, understand3: 2, apply1: 1, apply2: 1, apply3: 1 };
  assert.deepEqual(scoreCheck(nine, answers), { remember: 1, understand: 1 / 3, apply: 0 });
});

test('TC-CHECK-02 no bar under 2 answered items at a depth', () => {
  assert.deepEqual(scoreCheck(nine, { remember1: 0, remember2: 0, apply1: 0 }), { remember: 1, understand: null, apply: null });
});

test('TC-CHECK-03 the change line compares with the first try, and is never a grade', () => {
  const low = { remember: 1, understand: 1 / 3, apply: 0 };
  assert.equal(changeLine(null, low), 'first');
  assert.equal(changeLine(low, { remember: 1, understand: 2 / 3, apply: 1 }), 'canUse');
  assert.equal(changeLine(low, { remember: 1, understand: 1, apply: 0 }), 'grew');
  assert.equal(changeLine(low, low), 'same');
  assert.equal(changeLine(low, { remember: 2 / 3, understand: 0, apply: 0 }), 'review');
  for (const k of ['first', 'canUse', 'grew', 'same', 'review']) {
    assert.equal(typeof en.checks?.change?.[k], 'string', k);
    assert.doesNotMatch(en.checks.change[k], /\d|%|grade|score|marks/i, k);
  }
});

test('TC-CHECK-04 each quiz topic has 3 items per depth from the bundled packs', () => {
  const items = itemsFor(PACKS, 'cells');
  assert.equal(items.length, 9);
  for (const d of ['remember', 'understand', 'apply']) assert.equal(items.filter((i) => i.depth === d).length, 3);
  assert.deepEqual(itemsFor(PACKS, 'programming'), []);
});
