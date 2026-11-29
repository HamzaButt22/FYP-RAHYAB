/// <reference types="node" />
// Run with `pnpm test`. From one pick to forced-choice pairs (picks.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canonicalPair, isRiasec, pairsFromPick } from './picks.ts';

test('a pair is always written in the order R, I, A, S, E, C', () => {
  assert.equal(canonicalPair('S', 'R'), 'R-S');
  assert.equal(canonicalPair('R', 'S'), 'R-S');
  assert.equal(canonicalPair('C', 'E'), 'E-C');
  assert.equal(canonicalPair('A', 'A'), null);
});

test('one pick of three gives two pairs: the pick beats each option it passed over', () => {
  assert.deepEqual(pairsFromPick('S', ['E', 'S', 'R']), [
    { pair: 'S-E', picked: 'S' },
    { pair: 'R-S', picked: 'S' },
  ]);
});

test('one pick of six gives five pairs; the same type twice counts once', () => {
  const all = ['R', 'I', 'A', 'S', 'E', 'C'] as const;
  assert.equal(pairsFromPick('A', all).length, 5);
  assert.equal(pairsFromPick('A', ['I', 'I', 'A', 'I']).length, 1);
  assert.deepEqual(pairsFromPick('A', []), []);
});

test('only the six interest types are accepted', () => {
  assert.ok(isRiasec('E'));
  assert.ok(!isRiasec('X'));
  assert.ok(!isRiasec(3));
});
