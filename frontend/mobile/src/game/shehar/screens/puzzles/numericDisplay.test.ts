import { test } from 'node:test';
import assert from 'node:assert/strict';

import { numericDisplay } from './numericDisplay.ts';

const chairs = { answer: 15, unit: 'chairs' };
const rupees = { answer: 2000, unit: 'Rs' };

test('TC-GAME-NUM-01 a solved puzzle keeps the number next to its unit ("15 chairs", not "chairs")', () => {
  // The keypad clears what was typed after Check; the box must still show the answer once it is solved.
  assert.deepEqual(numericDisplay(chairs, '', { reveal: false, solved: true }), { value: '15', before: null, after: 'chairs' });
});

test('TC-GAME-NUM-01 while typing, the box shows the typed number; empty shows no unit-only text', () => {
  assert.deepEqual(numericDisplay(chairs, '12', { reveal: false, solved: false }), { value: '12', before: null, after: 'chairs' });
  assert.deepEqual(numericDisplay(chairs, '', { reveal: false, solved: false }), { value: '', before: null, after: null });
});

test('TC-GAME-NUM-01 a revealed answer and rupees show with separators and the Rs prefix', () => {
  assert.deepEqual(numericDisplay(rupees, '', { reveal: true, solved: false }), { value: '2,000', before: 'Rs', after: null });
  assert.deepEqual(numericDisplay({ answer: 7 }, '7', { reveal: false, solved: false }), { value: '7', before: null, after: null });
});
