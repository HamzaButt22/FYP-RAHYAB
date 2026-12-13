// TC-BENCH-15 Ustad Tariq's Circuit Guide: offline, rule-based hints that name the one thing wrong with the circuit
// on the board (open loop, short circuit, LED without a resistor) before the student turns the power on.
import assert from 'node:assert/strict';
import test from 'node:test';

import { tariqHint } from './mentor.ts';
import { emptyBench, part, simulate, type Bench } from './simulate.ts';

/** The fixed 5 V supply on the top rails (+ at T+57, 0 V at T-57). */
function leads(on = true): Bench {
  const b = emptyBench();
  b.psu.on = on;
  b.leads.push({ terminal: 'PSU5+', hole: 'T+57' }, { terminal: 'PSU-', hole: 'T-57' });
  return b;
}
/** + rail -> resistor (columns 10 to 14) -> LED (14 to 16) -> 0 V rail: the textbook LED circuit. */
function ledCircuit(b: Bench, opts: { resistor?: boolean; backwards?: boolean; gap?: boolean } = {}): Bench {
  const { resistor = true, backwards = false, gap = false } = opts;
  const led = backwards ? ['b16', 'b14'] : ['b14', 'b16'];
  if (resistor) {
    b.parts.push(part('r1', 'resistor', ['a10', 'a14'], { ohms: 330, nominal: 330 }));
    b.wires.push({ a: 'c10', b: 'T+10' });
  } else {
    b.wires.push({ a: 'c14', b: 'T+13' });
  }
  b.parts.push(part('led1', 'led', led, { colour: 'red' }));
  if (!gap) b.wires.push({ a: 'c16', b: 'T-16' });
  return b;
}
const hint = (b: Bench) => tariqHint(b);

test('TC-BENCH-15 an empty board, and a board with no supply leads, get a first step', () => {
  assert.equal(hint(emptyBench()), 'empty');
  const b = emptyBench();
  ledCircuit(b);
  assert.equal(hint(b), 'noLeads');
});

test('TC-BENCH-15 a correct LED circuit is fine, and says to switch on when the supply is off', () => {
  assert.equal(hint(ledCircuit(leads())), 'ok');
  assert.equal(hint(ledCircuit(leads(false))), 'supplyOff');
});

test('TC-BENCH-15 a gap in the loop is an open circuit', () => {
  assert.equal(hint(ledCircuit(leads(), { gap: true })), 'open');
  assert.equal(hint(ledCircuit(leads(false), { gap: true })), 'open'); // spotted before power is on
});

test('TC-BENCH-15 a wire straight from + to 0 V is a short circuit, even with the rest correct', () => {
  const b = ledCircuit(leads(false));
  b.wires.push({ a: 'T+40', b: 'T-40' });
  assert.equal(hint(b), 'short');
  const viaSwitch = ledCircuit(leads(false));
  viaSwitch.parts.push(part('s1', 'switch', ['e30', 'f30'], { closed: true }));
  viaSwitch.wires.push({ a: 'a30', b: 'T+30' }, { a: 'j30', b: 'B-30' }, { a: 'T-51', b: 'B-51' });
  assert.equal(hint(viaSwitch), 'short'); // a closed switch is a wire
  viaSwitch.parts[viaSwitch.parts.length - 1] = { ...viaSwitch.parts[viaSwitch.parts.length - 1], closed: false };
  assert.equal(hint(viaSwitch), 'supplyOff');
});

test('TC-BENCH-15 an LED straight across the supply needs a resistor, and a burnt LED says why', () => {
  const b = ledCircuit(leads(false), { resistor: false });
  assert.equal(hint(b), 'noResistor'); // warned before the power goes on
  b.psu.on = true;
  const after = simulate(b).bench; // 5 V across a bare LED burns it out
  assert.ok(after.parts.find((p) => p.id === 'led1')!.burnt);
  assert.equal(tariqHint(after), 'ledBurnt');
});

test('TC-BENCH-15 an LED the wrong way round, and an open switch in the loop, are named', () => {
  assert.equal(hint(ledCircuit(leads(), { backwards: true })), 'ledBackwards');
  const b = leads();
  b.parts.push(part('r1', 'resistor', ['a10', 'a14'], { ohms: 330, nominal: 330 }));
  b.parts.push(part('s1', 'switch', ['b14', 'b18'], { closed: false }));
  b.parts.push(part('led1', 'led', ['c18', 'c20'], { colour: 'red' }));
  b.wires.push({ a: 'c10', b: 'T+10' }, { a: 'd20', b: 'T-21' });
  assert.equal(hint(b), 'switchOpen');
  b.parts[1] = { ...b.parts[1], closed: true };
  assert.equal(hint(b), 'ok');
});
