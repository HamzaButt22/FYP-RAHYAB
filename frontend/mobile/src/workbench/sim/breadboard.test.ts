// TC-BENCH-01 the breadboard joins holes like a real 830-point board.
import assert from 'node:assert/strict';
import test from 'node:test';

import { COLS, HOLES, holeXY, isHole, stripOf } from './breadboard.ts';

test('TC-BENCH-01 rows a-e of one column are one strip, f-j another; the channel splits them', () => {
  assert.equal(stripOf('a12'), stripOf('e12'));
  assert.equal(stripOf('f12'), stripOf('j12'));
  assert.notEqual(stripOf('e12'), stripOf('f12'));
  assert.notEqual(stripOf('a12'), stripOf('a13'));
});

test('TC-BENCH-01 each power rail runs the whole length', () => {
  assert.equal(stripOf('T+3'), stripOf('T+61'));
  assert.notEqual(stripOf('T+3'), stripOf('T-3'));
  assert.notEqual(stripOf('T+3'), stripOf('B+3'));
});

test('TC-BENCH-01 830 holes, no rail hole in the gaps between groups of five, and nothing off the board', () => {
  assert.equal(COLS, 63);
  assert.equal(HOLES.length, 830);
  assert.ok(isHole('j63') && isHole('B-61'));
  assert.ok(!isHole('k1') && !isHole('a0') && !isHole('a64') && !isHole('T+8'));
  assert.throws(() => stripOf('z9'));
  const [e, f] = [holeXY('e10'), holeXY('f10')];
  assert.ok(f.y - e.y > 1, 'the channel is wider than one hole');
});
