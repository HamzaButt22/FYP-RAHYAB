import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALGEBRA_LEVELS,
  CHEM_REACTIONS,
  applyScaleStep,
  countReactionAtoms,
  isReactionBalanced,
  isScaleSolved,
} from './concepts.ts';

test('balance scale algebra reaches x = solution through valid balanced operations', () => {
  // 2x + 3 = 11 -> subtract 3 -> 2x = 8 -> divide by 2 -> x = 4
  const level = ALGEBRA_LEVELS[0];
  assert.equal(level.initial.leftX, 2);
  assert.equal(level.initial.leftConst, 3);
  assert.equal(level.initial.rightX, 0);
  assert.equal(level.initial.rightConst, 11);

  const s1 = applyScaleStep(level.initial, { kind: 'addConst', amount: -3 });
  assert.equal(s1.leftConst, 0);
  assert.equal(s1.rightConst, 8);
  assert.equal(isScaleSolved(s1).solved, false);

  const s2 = applyScaleStep(s1, { kind: 'divideBy', divisor: 2 });
  assert.equal(s2.leftX, 1);
  assert.equal(s2.rightConst, 4);
  const solved = isScaleSolved(s2);
  assert.equal(solved.solved, true);
  assert.equal(solved.value, 4);
});

test('chemical reaction balancer detects unbalanced vs balanced atom counts', () => {
  const water = CHEM_REACTIONS[0]; // H2 + O2 -> H2O
  const unbalanced = countReactionAtoms(water, [1, 1], [1]);
  assert.equal(isReactionBalanced(unbalanced), false);

  const balanced = countReactionAtoms(water, [2, 1], [2]);
  assert.equal(isReactionBalanced(balanced), true);
  assert.equal(balanced.left.H, 4);
  assert.equal(balanced.right.H, 4);
  assert.equal(balanced.left.O, 2);
  assert.equal(balanced.right.O, 2);
});
