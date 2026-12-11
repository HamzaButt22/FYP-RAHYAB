// TC-BENCH-02..04 circuits behave like real ones: Ohm's law with the bench supply and DMM, LEDs, and mistakes.
import assert from 'node:assert/strict';
import test from 'node:test';

import { emptyBench, part, simulate, type Bench } from './simulate.ts';

/** 5 V supply: + to the top + rail, COM to the top - rail. */
function powered(): Bench {
  const b = emptyBench();
  b.psu.on = true;
  b.leads.push({ terminal: 'PSU5+', hole: 'T+3' }, { terminal: 'PSU-', hole: 'T-3' });
  return b;
}
const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('TC-BENCH-02 a voltage divider gives the right voltage on the DMM', () => {
  const b = powered();
  b.parts.push(part('R1', 'resistor', ['a10', 'a14'], { ohms: 1000 }), part('R2', 'resistor', ['b14', 'b18'], { ohms: 1000 }));
  b.wires.push({ a: 'T+10', b: 'c10' }, { a: 'c18', b: 'T-18' });
  b.dmms[0] = { mode: 'dcv', redJack: 'V', red: 'd14', black: 'T-21', fuse: true };
  const r = simulate(b);
  near(r.volts('e14')!, 2.5, 0.01);
  assert.equal(r.dmms[0].unit, 'V');
  near(r.dmms[0].value!, 2.5, 0.01);
  near(r.psu.fixed.i, 0.0025, 0.0001);
});

test('TC-BENCH-02 the DMM on A in series reads the current; across the supply it blows its fuse', () => {
  const b = powered();
  b.parts.push(part('R1', 'resistor', ['a10', 'a14'], { ohms: 220 }));
  b.wires.push({ a: 'c14', b: 'T-15' });
  b.dmms[0] = { mode: 'dca', redJack: 'A', red: 'T+5', black: 'b10', fuse: true };
  const r = simulate(b);
  near(r.dmms[0].value!, 5 / 220.1, 0.0005);
  assert.equal(r.dmms[0].unit, 'mA');

  const s = powered();
  s.dmms[0] = { mode: 'dca', redJack: 'A', red: 'T+5', black: 'T-5', fuse: true };
  const blown = simulate(s);
  assert.ok(blown.events.some((e) => e.kind === 'dmm_fuse'));
  assert.equal(blown.bench.dmms[0].fuse, false);
  assert.equal(blown.dmms[0].warning, 'fuse', 'with the fuse gone the meter reads nothing');
});

test('TC-BENCH-03 an LED with 330 ohms lights at about 9 mA; reversed it stays dark; with no resistor it burns out', () => {
  const b = powered();
  b.parts.push(part('R1', 'resistor', ['a10', 'a14'], { ohms: 330 }), part('D1', 'led', ['b14', 'b18'], { colour: 'red' }));
  b.wires.push({ a: 'T+10', b: 'c10' }, { a: 'c18', b: 'T-18' });
  const r = simulate(b);
  near(r.leds.D1.current, (5 - 1.8) / 345, 0.0015);
  assert.ok(r.leds.D1.lit > 0.3);

  const rev = powered();
  rev.parts.push(part('R1', 'resistor', ['a10', 'a14'], { ohms: 330 }), part('D1', 'led', ['b18', 'b14'], { colour: 'red' }));
  rev.wires.push({ a: 'T+10', b: 'c10' }, { a: 'c18', b: 'T-18' });
  assert.equal(simulate(rev).leds.D1.lit, 0);

  const bare = powered();
  bare.parts.push(part('D1', 'led', ['a14', 'a18'], { colour: 'red' }));
  bare.wires.push({ a: 'T+15', b: 'c14' }, { a: 'c18', b: 'T-18' });
  const burnt = simulate(bare);
  assert.ok(burnt.events.some((e) => e.kind === 'led_burnt'));
  assert.equal(burnt.bench.parts[0].burnt, true);
  assert.equal(simulate(burnt.bench).leds.D1.lit, 0, 'a burnt LED stays dark');
});

test('TC-BENCH-04 the DMM on ohms reads series and parallel resistance with the supply off, and warns when live', () => {
  const b = emptyBench();
  b.parts.push(part('R1', 'resistor', ['a10', 'a14'], { ohms: 100 }), part('R2', 'resistor', ['b14', 'b18'], { ohms: 220 }));
  b.dmms[0] = { mode: 'ohm', redJack: 'V', red: 'c10', black: 'c18', fuse: true };
  near(simulate(b).dmms[0].value!, 320, 0.5);
  b.parts.push(part('R3', 'resistor', ['d10', 'd18'], { ohms: 320 }));
  near(simulate(b).dmms[0].value!, 160, 0.5);

  const open = emptyBench();
  open.dmms[0] = { mode: 'ohm', redJack: 'V', red: 'c10', black: 'c18', fuse: true };
  assert.equal(simulate(open).dmms[0].display, 'OL');

  const live = powered();
  live.parts.push(part('R1', 'resistor', ['a10', 'a14'], { ohms: 100 }));
  live.wires.push({ a: 'T+10', b: 'c10' }, { a: 'c14', b: 'T-15' });
  live.dmms[0] = { mode: 'ohm', redJack: 'V', red: 'd10', black: 'd14', fuse: true };
  assert.equal(simulate(live).dmms[0].warning, 'live');
});

test('TC-BENCH-04 continuity beeps on a wire, diode test reads an LED one way only', () => {
  const b = emptyBench();
  b.wires.push({ a: 'a10', b: 'a20' });
  b.dmms[0] = { mode: 'continuity', redJack: 'V', red: 'b10', black: 'b20', fuse: true };
  assert.equal(simulate(b).dmms[0].beep, true);
  const d = emptyBench();
  d.parts.push(part('D1', 'led', ['a10', 'a14'], { colour: 'red' }));
  d.dmms[0] = { mode: 'diode', redJack: 'V', red: 'b10', black: 'b14', fuse: true };
  near(simulate(d).dmms[0].value!, 1.8, 0.15);
  d.dmms[0] = { mode: 'diode', redJack: 'V', red: 'b14', black: 'b10', fuse: true };
  assert.equal(simulate(d).dmms[0].display, 'OL');
});

test('TC-BENCH-04 the variable supply follows its knob and goes into current limit on a short', () => {
  const b = emptyBench();
  b.psu = { on: true, varVolts: 9, varLimit: 0.1 };
  b.leads.push({ terminal: 'PSUV+', hole: 'B+3' }, { terminal: 'PSU-', hole: 'B-3' });
  b.parts.push(part('R1', 'resistor', ['a30', 'a34'], { ohms: 1000 }));
  b.wires.push({ a: 'B+31', b: 'c30' }, { a: 'c34', b: 'B-34' });
  const r = simulate(b);
  near(r.psu.variable.v, 9, 0.01);
  near(r.psu.variable.i, 0.009, 0.0002);
  b.wires.push({ a: 'B+40', b: 'B-40' });
  const short = simulate(b);
  assert.ok(short.psu.variable.cc);
  near(short.psu.variable.i, 0.1, 0.001);
});
