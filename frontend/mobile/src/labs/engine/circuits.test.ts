// TC-LAB-04..06 Circuits bench: Ohm's law with real meter placement, resistors in series and parallel, and
// charging a capacitor. Correct method gives the accepted value; a wrong set-up gives a wrong reading.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CORRECT_SETUP,
  bandOptions,
  bands,
  capacitorFor,
  capacitorVolts,
  checkCapacitor,
  checkOhm,
  checkPair,
  measurePair,
  parallelR,
  readMeters,
  resistorFor,
  resistorPairFor,
  seriesR,
} from './circuits.ts';

test('TC-LAB-04 colour bands follow the four-band code', () => {
  assert.deepEqual(bands(470), ['yellow', 'violet', 'brown', 'gold']);
  assert.deepEqual(bands(100), ['brown', 'black', 'brown', 'gold']);
  assert.deepEqual(bands(2200), ['red', 'red', 'red', 'gold']);
  const opts = bandOptions(470);
  assert.equal(opts.length, 3);
  assert.ok(opts.includes(470));
  assert.equal(new Set(opts).size, 3);
});

test('TC-LAB-04 each student gets a repeatable resistor within its 5% tolerance', () => {
  const a = resistorFor('student-a');
  assert.deepEqual(a, resistorFor('student-a'));
  assert.ok(Math.abs(a.actual - a.nominal) / a.nominal <= 0.05);
});

test('TC-LAB-04 correct meters give V and I that fit V = IR; a wrong set-up gives a fault', () => {
  const r = { nominal: 220, actual: 216 };
  const ok = readMeters(CORRECT_SETUP, 6, r, 'seed', 0);
  assert.equal(ok.fault, null);
  assert.ok(Math.abs(ok.volts / (ok.milliamps / 1000) - 216) < 216 * 0.03);

  const shorted = readMeters({ ammeter: 'parallel', voltmeter: 'parallel' }, 6, r, 'seed', 0);
  assert.equal(shorted.fault, 'fuse');
  const blocked = readMeters({ ammeter: 'series', voltmeter: 'series' }, 6, r, 'seed', 0);
  assert.equal(blocked.fault, 'noCurrent');
  assert.ok(blocked.milliamps < 0.1 && blocked.volts > 5.9);
  assert.equal(readMeters({ ammeter: 'parallel', voltmeter: 'parallel' }, 0, r, 'seed', 0).fault, null);
});

test('TC-LAB-04 Ohm check needs 5 readings over 6 V and a gradient close to the graph', () => {
  const r = { nominal: 220, actual: 216 };
  const rows = [2, 4, 6, 8, 10].map((v, i) => readMeters(CORRECT_SETUP, v, r, 'seed', i));
  assert.equal(checkOhm(rows.slice(0, 4), 216).state, 'needReadings');
  assert.equal(checkOhm([2, 2.5, 3, 3.5, 4].map((v, i) => readMeters(CORRECT_SETUP, v, r, 's', i)), 216).state, 'needSpread');
  const good = checkOhm(rows, 214);
  assert.equal(good.state, 'done');
  assert.ok(good.fitted && Math.abs(good.fitted - 216) < 6);
  assert.equal(checkOhm(rows, 150).state, 'offGraph');
  assert.equal(checkOhm(rows, 0.216).state, 'offGraph'); // forgot to change mA into A
});

test('TC-LAB-05 series adds; parallel is smaller than the smallest', () => {
  assert.equal(seriesR(100, 220), 320);
  assert.equal(parallelR(100, 220).toFixed(1), '68.8');
  assert.ok(parallelR(100, 220) < 100);
  const pair = resistorPairFor('student-a');
  assert.notEqual(pair[0].nominal, pair[1].nominal);
  const m = measurePair(pair, 'series', 'student-a');
  assert.ok(Math.abs(m - seriesR(pair[0].actual, pair[1].actual)) < m * 0.01);
  const want = { series: seriesR(pair[0].nominal, pair[1].nominal), parallel: parallelR(pair[0].nominal, pair[1].nominal) };
  assert.equal(checkPair(pair, want.series, want.parallel).state, 'done');
  assert.equal(checkPair(pair, want.series, want.series).state, 'parallelOff');
  assert.equal(checkPair(pair, pair[0].nominal, want.parallel).state, 'seriesOff');
});

test('TC-LAB-06 a capacitor reaches 63% of the supply after one time constant RC', () => {
  const c = capacitorFor('student-a');
  assert.deepEqual(c, capacitorFor('student-a'));
  const tau = c.ohms * c.farads;
  assert.ok(Math.abs(capacitorVolts(c, tau) / c.supply - 0.632) < 0.001);
  assert.equal(capacitorVolts(c, 0), 0);
  const rows = [0, 2, 4, 6, 8, 10, 12, 15].map((tt) => ({ t: tt * (tau / 5), v: capacitorVolts(c, tt * (tau / 5)) }));
  assert.equal(checkCapacitor(c, rows.slice(0, 4), tau).state, 'needReadings');
  assert.equal(checkCapacitor(c, rows, tau * 1.05).state, 'done');
  assert.equal(checkCapacitor(c, rows, tau * 2).state, 'off');
  const short = [0, 1, 2, 3, 4, 5].map((tt) => ({ t: tt * (tau / 10), v: 1 }));
  assert.equal(checkCapacitor(c, short, tau).state, 'needLonger');
});
