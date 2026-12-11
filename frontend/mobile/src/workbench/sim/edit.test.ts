// TC-BENCH-08 parts go on the breadboard the way they fit on a real one.
import assert from 'node:assert/strict';
import test from 'node:test';

import { footprint, itemAt, moveProblem, placeProblem, wireProblem } from './edit.ts';
import { emptyBench, part } from './simulate.ts';

test('TC-BENCH-08 a 14-pin chip straddles the channel: pin 1 in row f, pin 14 above it in row e', () => {
  const pins = footprint('74LS08', ['f10'])!;
  assert.equal(pins.length, 14);
  assert.equal(pins[0], 'f10');
  assert.equal(pins[6], 'f16');
  assert.equal(pins[7], 'e16');
  assert.equal(pins[13], 'e10');
  assert.equal(footprint('74LS08', ['c10']), null, 'a chip cannot sit across one half only');
  assert.equal(footprint('74LS08', ['f60']), null, 'it would hang off the end');
});

test('TC-BENCH-08 a slide switch takes three holes in a row; two-lead parts take the two holes you choose', () => {
  assert.deepEqual(footprint('slide', ['a20']), ['a20', 'a21', 'a22']);
  assert.deepEqual(footprint('resistor', ['a10', 'a14']), ['a10', 'a14']);
  assert.equal(footprint('resistor', ['a10', 'a10']), null);
  assert.equal(footprint('resistor', ['a10', 'a30']), null, 'the leads only stretch so far');
});

test('TC-BENCH-08 one lead per hole: a taken hole is refused, a free one is fine', () => {
  const b = emptyBench();
  b.parts.push(part('U1', '74LS08', footprint('74LS08', ['f10'])!));
  b.wires.push({ a: 'a30', b: 'T+31' });
  assert.equal(placeProblem(b, ['e12', 'e20']), 'taken');
  assert.equal(placeProblem(b, ['a30', 'a34']), 'taken');
  assert.equal(placeProblem(b, ['a40', 'a44']), null);
  assert.equal(wireProblem(b, 'a40', 'a40'), 'same');
  assert.equal(wireProblem(b, 'T+31', 'a50'), 'taken');
  assert.equal(wireProblem(b, 'b30', 'T-31'), null);
  assert.deepEqual(itemAt(b, 'e12'), { type: 'part', id: 'U1' });
  assert.deepEqual(itemAt(b, 'T+31'), { type: 'wire', index: 0 });
  assert.equal(itemAt(b, 'j50'), null);
});

test('TC-BENCH-08 moving a part keeps its shape and stays on the board', () => {
  const b = emptyBench();
  b.parts.push(part('U1', '74LS08', footprint('74LS08', ['f10'])!), part('R1', 'resistor', ['a30', 'a34']));
  assert.deepEqual(moveProblem(b, 'U1', 5, 0), { pins: footprint('74LS08', ['f15'])! });
  assert.deepEqual(moveProblem(b, 'U1', 0, -3), { error: 'straddle' });
  assert.deepEqual(moveProblem(b, 'R1', 0, 1), { pins: ['b30', 'b34'] });
  assert.deepEqual(moveProblem(b, 'R1', -20, 4), { error: 'taken' }); // onto e10, pin 14 of the chip
  assert.deepEqual(moveProblem(b, 'R1', 40, 0), { error: 'offBoard' });
});
