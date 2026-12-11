// TC-BENCH-05..07 7400-series chips on the breadboard: truth tables, power, floating inputs, damage, faults.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHIPS, testChip } from './parts.ts';
import { emptyBench, part, simulate, type Bench } from './simulate.ts';

/**
 * A 14-pin chip with pin 1 at e10 (pins 1-7 along row e, 8-14 back along row f), powered from the 5 V supply.
 * Inputs are tied LOW with a wire to the - rail or left floating (TTL reads floating as HIGH). The first gate's
 * output drives an LED through 330 ohms.
 */
function gateBench(kind: string, inputs: [number, number][], out: number, levels: (0 | 1)[]): Bench {
  const b = emptyBench();
  b.psu.on = true;
  b.leads.push({ terminal: 'PSU5+', hole: 'T+3' }, { terminal: 'PSU-', hole: 'T-3' });
  b.parts.push(part('U1', kind, pinHoles(10)));
  b.wires.push({ a: 'T+40', b: 'T+3' }, { a: 'j10', b: 'T+10' }, { a: 'a16', b: 'T-16' }); // Vcc pin 14 at f10, GND pin 7 at e16
  const [ins] = inputs;
  ins.forEach((pin, i) => {
    if (levels[i] === 0) b.wires.push({ a: holeOfPin(pin, 'far'), b: pin <= 7 ? `T-${railCol(10 + pin - 1)}` : `B-${railCol(10 + 14 - pin)}` });
  });
  b.leads.push({ terminal: 'PSU-', hole: 'B-3' });
  b.parts.push(part('R1', 'resistor', [holeOfPin(out, 'far'), 'a40'], { ohms: 330 }), part('D1', 'led', ['b40', 'b44'], { colour: 'red' }));
  b.wires.push({ a: 'c44', b: 'T-45' });
  return b;
}
/** Holes for pins 1..14 with pin 1 at e{c}. */
function pinHoles(c: number): string[] {
  return Array.from({ length: 14 }, (_, i) => (i < 7 ? `e${c + i}` : `f${c + 13 - i}`));
}
/** A free hole in the same strip as a pin, away from the chip (rows a or j). */
function holeOfPin(pin: number, _where: 'far'): string {
  return pin <= 7 ? `a${10 + pin - 1}` : `j${10 + 14 - pin}`;
}
const railCol = (c: number) => ((c - 3) % 6 === 5 ? c + 1 : c); // rail holes come in groups of five

const TABLES: Record<string, (a: number, b: number) => number> = {
  '74LS00': (a, b) => Number(!(a && b)),
  '74LS08': (a, b) => Number(a && b),
  '74LS32': (a, b) => Number(a || b),
  '74LS86': (a, b) => a ^ b,
  '74LS02': (a, b) => Number(!(a || b)),
};

test('TC-BENCH-05 every two-input gate chip follows its truth table on the first gate', () => {
  for (const [kind, fn] of Object.entries(TABLES)) {
    const def = CHIPS[kind];
    const g = def.gates[0];
    for (const [a, bb] of [[0, 0], [0, 1], [1, 0], [1, 1]] as [0 | 1, 0 | 1][]) {
      const r = simulate(gateBench(kind, [g.ins as [number, number]], g.out, [a, bb]));
      assert.equal(r.leds.D1.lit > 0.1 ? 1 : 0, fn(a, bb), `${kind} ${a}${bb}`);
    }
  }
});

test('TC-BENCH-05 the 74LS04 inverts', () => {
  const g = CHIPS['74LS04'].gates[0];
  for (const a of [0, 1] as (0 | 1)[]) {
    const r = simulate(gateBench('74LS04', [[g.ins[0], g.ins[0]] as [number, number]], g.out, [a, a]));
    assert.equal(r.leds.D1.lit > 0.1 ? 1 : 0, 1 - a);
  }
});

test('TC-BENCH-06 a chip without power does nothing; 12 V destroys it', () => {
  const g = CHIPS['74LS32'].gates[0];
  const b = gateBench('74LS32', [g.ins as [number, number]], g.out, [1, 1]);
  b.wires = b.wires.filter((w) => w.a !== 'j10'); // pull the Vcc wire
  const r = simulate(b);
  assert.equal(r.chips.U1.powered, false);
  assert.equal(r.leds.D1.lit, 0);

  const hot = gateBench('74LS32', [g.ins as [number, number]], g.out, [1, 1]);
  hot.leads = hot.leads.map((l) => (l.terminal === 'PSU5+' ? { ...l, terminal: 'PSUV+' } : l));
  hot.psu = { on: true, varVolts: 12, varLimit: 1 };
  const burnt = simulate(hot);
  assert.ok(burnt.events.some((e) => e.kind === 'chip_burnt'));
  assert.equal(burnt.bench.parts.find((p) => p.id === 'U1')!.burnt, true);
});

test('TC-BENCH-06 two outputs wired together that disagree are flagged', () => {
  const b = emptyBench();
  b.psu.on = true;
  b.leads.push({ terminal: 'PSU5+', hole: 'T+3' }, { terminal: 'PSU-', hole: 'T-3' });
  b.parts.push(part('U1', '74LS04', pinHoles(10)));
  b.wires.push({ a: 'j10', b: 'T+10' }, { a: 'a16', b: 'T-16' });
  b.wires.push({ a: 'a10', b: 'T-11' }); // gate 1 input LOW -> output pin 2 HIGH; gate 2 input pin 3 floating -> pin 4 LOW
  b.wires.push({ a: 'b11', b: 'b13' }); // pin 2 joined to pin 4
  const r = simulate(b);
  assert.ok(r.events.some((e) => e.kind === 'output_clash'));
});

test('TC-BENCH-07 the IC tester finds a faulty chip and passes good ones', () => {
  for (const kind of Object.keys(CHIPS)) assert.equal(testChip(kind).pass, true, kind);
  const bad = testChip('74LS08', { gate: 2, stuck: 0 });
  assert.equal(bad.pass, false);
  assert.deepEqual(bad.failedGates, [3]);
});

test('TC-BENCH-07 a faulty gate is wrong on the breadboard too', () => {
  const g = CHIPS['74LS08'].gates[0];
  const b = gateBench('74LS08', [g.ins as [number, number]], g.out, [1, 1]);
  b.parts[0].fault = { gate: 0, stuck: 0 };
  assert.equal(simulate(b).leds.D1.lit, 0);
});
