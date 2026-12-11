import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BOOLEAN_VAULT_LEVELS,
  DISPATCH_ROUNDS,
  SPATIAL_PUZZLES,
  checkDispatchRecall,
  countCubes,
  evaluateBooleanVault,
  foldsToCube,
  isMirrorOnly,
  isPureRotation,
} from './cognitive.ts';

test('every boolean vault level has a unique valid assignment of A, B, C', () => {
  assert.ok(BOOLEAN_VAULT_LEVELS.length >= 5);
  for (const level of BOOLEAN_VAULT_LEVELS) {
    let solutions = 0;
    for (const a of [false, true]) {
      for (const b of [false, true]) {
        for (const c of [false, true]) {
          if (evaluateBooleanVault(level, { A: a, B: b, C: c }).allSatisfied) solutions += 1;
        }
      }
    }
    assert.equal(solutions, 1, `Level ${level.id} must have exactly 1 solution`);
  }
});

test('rotation puzzles have one true rotation and at least one mirror trap', () => {
  for (const puzzle of SPATIAL_PUZZLES) {
    if (puzzle.kind !== 'rotate') continue;
    for (const opt of puzzle.options) {
      assert.equal(isPureRotation(puzzle.target, opt.grid), opt.id === puzzle.correctId, `${puzzle.id} ${opt.id}`);
    }
    assert.ok(puzzle.options.some((o) => isMirrorOnly(puzzle.target, o.grid)), `${puzzle.id} needs a mirror option`);
  }
});

test('stack puzzles offer the true cube count', () => {
  for (const puzzle of SPATIAL_PUZZLES) {
    if (puzzle.kind === 'stack') assert.ok(puzzle.choices.includes(countCubes(puzzle.heights)), puzzle.id);
  }
});

test('cube nets: the fold checker knows the classic cases, and each net puzzle has one answer', () => {
  assert.equal(foldsToCube([[0, 1, 0], [1, 1, 1], [0, 1, 0], [0, 1, 0]]), true); // cross
  assert.equal(foldsToCube([[1, 1, 1, 1, 1, 1]]), false); // a strip of six
  assert.equal(foldsToCube([[1, 1, 1], [1, 1, 1]]), false); // 2 by 3 block
  for (const puzzle of SPATIAL_PUZZLES) {
    if (puzzle.kind !== 'net') continue;
    for (const opt of puzzle.options) {
      assert.equal(foldsToCube(opt.grid), opt.id === puzzle.correctId, `${puzzle.id} ${opt.id}`);
    }
  }
});

test('spatial lab has 6 levels of growing kinds', () => {
  assert.deepEqual(SPATIAL_PUZZLES.map((p) => p.kind), ['rotate', 'rotate', 'stack', 'stack', 'net', 'net']);
});

test('dispatch rounds grow from 3 to 7 numbers and the math answer is offered', () => {
  assert.deepEqual(DISPATCH_ROUNDS.map((r) => r.sequence.length), [3, 4, 5, 6, 7]);
  for (const r of DISPATCH_ROUNDS) assert.ok(r.mathChoices.includes(r.mathAnswer));
  const round = DISPATCH_ROUNDS[0];
  assert.equal(checkDispatchRecall(round.sequence, [...round.sequence]), true);
  assert.equal(checkDispatchRecall(round.sequence, [...round.sequence].reverse()), false);
});
