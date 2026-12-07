import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALGEBRA_LEVELS,
  CHEM_REACTIONS,
  type ScaleState,
  applyScaleStep,
  countReactionAtoms,
  isReactionBalanced,
  isScaleSolved,
  panWeights,
} from './concepts.ts';

test('every algebra level starts balanced at its solution and is not already solved', () => {
  assert.ok(ALGEBRA_LEVELS.length >= 5);
  for (const level of ALGEBRA_LEVELS) {
    const w = panWeights(level.initial, level.solution);
    assert.equal(w.left, w.right, level.id);
    assert.equal(isScaleSolved(level.initial, level.solution).solved, false, level.id);
  }
});

test('3x + 4 = 19: one-sided steps tip the scale, matching steps solve it, uneven splits are refused', () => {
  const level = ALGEBRA_LEVELS.find((l) => l.equationLabel === '3x + 4 = 19');
  assert.ok(level);
  const x = level.solution;
  let s: ScaleState | null = level.initial;
  const step = (op: Parameters<typeof applyScaleStep>[1]) => {
    s = applyScaleStep(s!, op);
    assert.ok(s, JSON.stringify(op));
  };
  step({ side: 'left', kind: 'addConst', amount: -4 });
  const tipped = panWeights(s!, x);
  assert.ok(tipped.left < tipped.right, 'taking from one pan only tips the scale');
  assert.equal(applyScaleStep(s!, { side: 'left', kind: 'divide', divisor: 2 }), null, '3x cannot split in two');
  step({ side: 'right', kind: 'addConst', amount: -4 });
  step({ side: 'left', kind: 'divide', divisor: 3 });
  assert.equal(isScaleSolved(s!, x).solved, false, 'unbalanced is not solved');
  step({ side: 'right', kind: 'divide', divisor: 3 });
  assert.deepEqual(isScaleSolved(s!, x), { solved: true, value: 5 });
  assert.equal(applyScaleStep(s!, { side: 'left', kind: 'addX', amount: -2 }), null, 'cannot take boxes that are not there');
});

/** Smallest whole-number coefficients 1..6 that balance the reaction, or null. */
function solve(rxn: (typeof CHEM_REACTIONS)[number]): number[] | null {
  const n = rxn.reactants.length + rxn.products.length;
  const total = 6 ** n;
  for (let k = 0; k < total; k++) {
    const coeffs = Array.from({ length: n }, (_, i) => (Math.floor(k / 6 ** i) % 6) + 1);
    const counts = countReactionAtoms(rxn, coeffs.slice(0, rxn.reactants.length), coeffs.slice(rxn.reactants.length));
    if (isReactionBalanced(counts)) return coeffs;
  }
  return null;
}

test('every reaction can be balanced with 1 to 6 of each molecule, and none starts balanced', () => {
  assert.ok(CHEM_REACTIONS.length >= 5);
  for (const rxn of CHEM_REACTIONS) {
    assert.ok(solve(rxn), `${rxn.id} has no answer within 1..6`);
    const ones = countReactionAtoms(rxn, rxn.reactants.map(() => 1), rxn.products.map(() => 1));
    assert.equal(isReactionBalanced(ones), false, `${rxn.id} starts balanced`);
  }
});

test('water balances as 2 H2 + O2 -> 2 H2O', () => {
  const water = CHEM_REACTIONS[0];
  const balanced = countReactionAtoms(water, [2, 1], [2]);
  assert.equal(isReactionBalanced(balanced), true);
  assert.equal(balanced.left.H, 4);
  assert.equal(balanced.right.O, 2);
});
