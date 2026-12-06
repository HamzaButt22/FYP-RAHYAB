import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BOOLEAN_VAULT_LEVELS,
  DISPATCH_ROUNDS,
  SPATIAL_PUZZLES,
  checkDispatchRecall,
  evaluateBooleanVault,
  isPureRotation,
} from './cognitive.ts';

test('every boolean vault level has a unique valid assignment of A, B, C', () => {
  for (const level of BOOLEAN_VAULT_LEVELS) {
    let solutions = 0;
    for (const a of [false, true]) {
      for (const b of [false, true]) {
        for (const c of [false, true]) {
          const res = evaluateBooleanVault(level, { A: a, B: b, C: c });
          if (res.allSatisfied) solutions += 1;
        }
      }
    }
    assert.equal(solutions, 1, `Level ${level.id} must have exactly 1 solution`);
  }
});

test('every spatial puzzle has exactly one true rotation and non-rotation distractors', () => {
  for (const puzzle of SPATIAL_PUZZLES) {
    let rotationMatches = 0;
    for (const opt of puzzle.options) {
      const isRot = isPureRotation(puzzle.target, opt.grid);
      if (opt.id === puzzle.correctId) {
        assert.equal(isRot, true, `Puzzle ${puzzle.id} correct option must be a rotation`);
        rotationMatches += 1;
      } else {
        assert.equal(isRot, false, `Puzzle ${puzzle.id} distractor ${opt.id} must not be a rotation`);
      }
    }
    assert.equal(rotationMatches, 1);
  }
});

test('dispatch memory checks exact sequence recall', () => {
  const round = DISPATCH_ROUNDS[0];
  assert.equal(checkDispatchRecall(round.sequence, [...round.sequence]), true);
  assert.equal(checkDispatchRecall(round.sequence, [...round.sequence].reverse()), false);
});
