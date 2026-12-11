// TC-LAB-03 the lab maths every practical uses: best-fit line, % difference, rounding and repeatable noise.
import assert from 'node:assert/strict';
import test from 'node:test';

import { fitLine, jitter, percentDiff, roundTo, sig } from './science.ts';

test('TC-LAB-03 fitLine finds the gradient and intercept of noisy straight-line data', () => {
  const pts = [0, 1, 2, 3, 4, 5].map((x) => ({ x, y: 2 * x + 1 + (x % 2 ? 0.05 : -0.05) }));
  const fit = fitLine(pts);
  assert.ok(fit);
  assert.ok(Math.abs(fit.slope - 2) < 0.05);
  assert.ok(Math.abs(fit.intercept - 1) < 0.15);
});

test('TC-LAB-03 fitLine needs two different x values', () => {
  assert.equal(fitLine([{ x: 1, y: 2 }]), null);
  assert.equal(fitLine([{ x: 1, y: 2 }, { x: 1, y: 3 }]), null);
});

test('TC-LAB-03 percentDiff, roundTo and sig', () => {
  assert.equal(percentDiff(9.6, 9.8).toFixed(2), '2.04');
  assert.equal(percentDiff(0, 0), 0);
  assert.equal(roundTo(4.736, 0.01), 4.74);
  assert.equal(roundTo(123.456, 0.1), 123.5);
  assert.equal(sig(0.0046812, 3), '0.00468');
  assert.equal(sig(466.4, 3), '466');
  assert.equal(sig(9.8, 3), '9.80');
});

test('TC-LAB-03 jitter is repeatable for one student and differs between students', () => {
  assert.equal(jitter('student-a:ohm', 3), jitter('student-a:ohm', 3));
  assert.notEqual(jitter('student-a:ohm', 3), jitter('student-b:ohm', 3));
  for (let i = 0; i < 200; i++) {
    const j = jitter('s', i);
    assert.ok(j >= -1 && j <= 1, `jitter ${j} out of range`);
  }
});
