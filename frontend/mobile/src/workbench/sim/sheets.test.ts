// TC-BENCH-09..14 each lab sheet passes a correct circuit, made with any layout, and explains what is wrong
// with a broken one. The checks work like a teacher: they flip the switches and look at the LEDs and meters.
import assert from 'node:assert/strict';
import test from 'node:test';

import { footprint } from './edit.ts';
import { SHEETS, boxFor, emptyNotebook, exercise, record, type Notebook, type SheetId } from './sheets.ts';
import { emptyBench, simulate, type Bench, type Placed } from './simulate.ts';

const SEED = 'student-7';
const sheet = (id: SheetId) => SHEETS.find((s) => s.id === id)!;
const take = (id: SheetId, partId: string, pins: string[], extra: Partial<Placed> = {}): Placed => {
  const item = boxFor(sheet(id), SEED).find((p) => p.id === partId)!;
  assert.ok(item, `${partId} is in the box`);
  return { ...item, pins, ...extra };
};

/** A rail hole at column c, or the next one when c falls in a gap between groups of five. */
const rail = (c: number) => ((c - 3) % 6 === 5 ? c + 1 : c);
/** Fixed 5 V on the top rails, the bottom rails joined to them. */
function powered(): Bench {
  const b = emptyBench();
  b.psu.on = true;
  b.leads.push({ terminal: 'PSU5+', hole: 'T+57' }, { terminal: 'PSU-', hole: 'T-57' });
  b.wires.push({ a: 'T+61', b: 'B+61' }, { a: 'T-60', b: 'B-60' });
  return b;
}
/** A slide switch in row c from column c, its ends on - and +: the middle pin (column c + 1) is the logic level. */
function logicSwitch(b: Bench, id: SheetId, partId: string, c: number, ends = true) {
  b.parts.push(take(id, partId, footprint('slide', [`c${c}`])!));
  if (ends) b.wires.push({ a: `a${c}`, b: `T-${rail(c)}` }, { a: `a${c + 2}`, b: `T+${rail(c + 2)}` });
}
/** An LED driven from hole `from`: a 330 ohm resistor to column c (bottom half), the LED to c + 2, then 0 V. */
function ledOut(b: Bench, id: SheetId, ledId: string, rId: string, from: string, c: number) {
  b.parts.push(take(id, rId, [from, `h${c}`]), take(id, ledId, [`i${c}`, `i${c + 2}`]));
  b.wires.push({ a: `j${c + 2}`, b: `B-${rail(c + 2)}` });
}
/** A 14-pin chip with pin 1 at f{col}: pin 14 to +5 V, pin 7 to 0 V. */
function chip(b: Bench, id: SheetId, partId: string, col: number) {
  const item = boxFor(sheet(id), SEED).find((p) => p.id === partId)!;
  b.parts.push({ ...item, pins: footprint(item.kind, [`f${col}`])! });
  b.wires.push({ a: `d${col}`, b: `T+${rail(col)}` }, { a: `j${col + 6}`, b: `B-${rail(col + 6)}` });
}
/** A free hole joined to a chip pin: row h below pins 1-7, row b above pins 8-14. */
const pinHole = (col: number, pin: number) => (pin <= 7 ? `h${col + pin - 1}` : `b${col + 14 - pin}`);

/** Switch A's level is on column 4, switch B's on column 10. */
function inputs(b: Bench, id: SheetId, ends = true) {
  logicSwitch(b, id, 'SA', 3, ends);
  logicSwitch(b, id, 'SB', 9);
}

function nandOr(ends = true) {
  const b = powered();
  inputs(b, 'nand', ends);
  chip(b, 'nand', 'U1', 20);
  // gate 1 (pins 1,2 -> 3) is NOT A; gate 2 (4,5 -> 6) is NOT B; gate 4 (12,13 -> 11) NANDs them: A OR B.
  b.wires.push({ a: 'b4', b: 'i20' }, { a: 'g20', b: 'g21' }, { a: 'b10', b: 'i23' }, { a: 'g23', b: 'g24' });
  b.wires.push({ a: 'j22', b: 'a21' }, { a: 'j25', b: 'a22' }); // outputs 3 and 6 to inputs 13 and 12
  ledOut(b, 'nand', 'LY', 'R1', pinHole(20, 11), 28);
  return b;
}

test('TC-BENCH-09 every sheet has an aim, a box of parts, topics and a stable level', () => {
  const levels = SHEETS.map((s) => s.level);
  assert.equal(new Set(levels).size, SHEETS.length);
  for (const s of SHEETS) {
    assert.ok(s.topics.length > 0, s.id);
    assert.ok(boxFor(s, SEED).length > 0, s.id);
  }
  assert.deepEqual(boxFor(sheet('ohm'), SEED), boxFor(sheet('ohm'), SEED), 'the same student gets the same box');
});

test('TC-BENCH-10 half adder: a correct build passes, a missing power wire and swapped chips fail', () => {
  const build = (swap = false, noPower = false) => {
    const b = powered();
    inputs(b, 'adder');
    chip(b, 'adder', swap ? 'U2' : 'U1', 20); // 74LS86 (XOR) gives S
    chip(b, 'adder', swap ? 'U1' : 'U2', 40); // 74LS08 (AND) gives C
    if (noPower) b.wires = b.wires.filter((w) => w.a !== 'd20');
    // A to pin 1 of both chips, B to pin 2 of both.
    b.wires.push({ a: 'b4', b: 'i20' }, { a: 'g20', b: 'g40' }, { a: 'b10', b: 'i21' }, { a: 'g21', b: 'g41' });
    ledOut(b, 'adder', 'LS', 'R1', pinHole(20, 3), 28);
    ledOut(b, 'adder', 'LC', 'R2', pinHole(40, 3), 48);
    return b;
  };
  const nb = emptyNotebook();
  assert.deepEqual(sheet('adder').check(build(), nb, SEED), { ok: true, key: 'done' });
  const swapped = sheet('adder').check(build(true), nb, SEED);
  assert.equal(swapped.ok, false);
  assert.equal(swapped.key, 'wrongOutput');
  assert.equal(sheet('adder').check(build(false, true), nb, SEED).key, 'chipUnpowered');
});

test('TC-BENCH-10 the check reads what each switch does, not how it is wired', () => {
  const stuck = nandOr(false); // switch A has no wires to + and -, so its pin floats and the gate reads HIGH
  const rows = exercise(stuck, ['SA', 'SB'], []).rows;
  assert.ok(rows.every((r) => r.ins[0] === rows[0].ins[0]), 'switch A never changes its level');
  assert.deepEqual(sheet('nand').check(stuck, emptyNotebook(), SEED), { ok: false, key: 'switchStuck', params: { part: 'A' } });
  const missing = nandOr();
  missing.parts = missing.parts.filter((p) => p.id !== 'LY');
  assert.deepEqual(sheet('nand').check(missing, emptyNotebook(), SEED), { ok: false, key: 'notPlaced', params: { part: 'Y' } });
  const off = nandOr();
  off.psu.on = false;
  assert.equal(sheet('nand').check(off, emptyNotebook(), SEED).key, 'powerOff');
});

test('TC-BENCH-11 OR from NAND gates only: three NANDs pass', () => {
  assert.deepEqual(sheet('nand').check(nandOr(), emptyNotebook(), SEED), { ok: true, key: 'done' });
});

test('TC-BENCH-12 truth tables: the circuit must match the gate and what the student wrote down', () => {
  const b = powered();
  inputs(b, 'gates');
  chip(b, 'gates', 'U4', 20); // 74LS32 OR
  b.wires.push({ a: 'b4', b: 'i20' }, { a: 'b10', b: 'i21' });
  ledOut(b, 'gates', 'LY', 'R1', pinHole(20, 3), 28);
  const nb: Notebook = { ...emptyNotebook(), gate: 'OR', table: { 'OR:LY': [0, 1, 1, 1] } };
  assert.deepEqual(sheet('gates').check(b, nb, SEED), { ok: true, key: 'gateDone', params: { gate: 'OR' } });
  assert.equal(sheet('gates').check(b, { ...nb, table: { 'OR:LY': [0, 1, 0, 1] } }, SEED).key, 'tableWrong');
  assert.equal(sheet('gates').check(b, { ...nb, gate: 'AND', table: { 'AND:LY': [0, 0, 0, 1] } }, SEED).key, 'wrongOutput');
  const others = ['NOT', 'AND', 'NAND', 'XOR'];
  assert.deepEqual(sheet('gates').check(b, { ...nb, passed: others }, SEED), { ok: true, key: 'done' });
});

test("TC-BENCH-13 Ohm's law: readings recorded from the two meters give R from the gradient", () => {
  const s = sheet('ohm');
  const R = boxFor(s, SEED).find((p) => p.id === 'R1')!;
  let nb = emptyNotebook();
  for (const volts of [2, 4, 6, 8, 10, 12]) {
    const b = emptyBench();
    b.psu = { on: true, varVolts: volts, varLimit: 0.5 };
    b.leads.push({ terminal: 'PSUV+', hole: 'T+3' }, { terminal: 'PSU-', hole: 'T-3' });
    b.parts.push({ ...R, pins: ['a10', 'a14'] });
    b.wires.push({ a: 'c14', b: 'T-15' });
    b.dmms[0] = { mode: 'dca', redJack: 'A', red: 'T+9', black: 'b10', fuse: true }; // ammeter in series
    b.dmms[1] = { mode: 'dcv', redJack: 'V', red: 'd10', black: 'd14', fuse: true }; // voltmeter across R
    const rec = record(s, simulate(b), nb);
    assert.equal(rec.problem, undefined);
    nb = rec.notebook;
  }
  assert.equal(nb.rows.length, 6);
  const ohms = R.ohms!;
  assert.equal(s.check(emptyBench(), { ...nb, answer: String(ohms) }, SEED).key, 'done');
  assert.equal(s.check(emptyBench(), { ...nb, answer: String(ohms * 1.3) }, SEED).key, 'offGraph');
  assert.equal(s.check(emptyBench(), { ...nb, rows: nb.rows.slice(0, 3), answer: String(ohms) }, SEED).key, 'needReadings');
});

test('TC-BENCH-13 one meter on V and one on A, or the reading is refused', () => {
  const b = emptyBench();
  b.dmms[0].mode = 'dcv';
  assert.equal(record(sheet('ohm'), simulate(b), emptyNotebook()).problem, 'needBothMeters');
});

test('TC-BENCH-14 LED: 220 ohms gives about 14 mA on the meter and passes; no meter in series is not enough', () => {
  const s = sheet('led');
  const b = powered();
  const r220 = boxFor(s, SEED).find((p) => p.kind === 'resistor' && p.ohms === 220)!;
  b.parts.push({ ...r220, pins: ['a10', 'a14'] }, take('led', 'D1', ['b14', 'b18']));
  b.wires.push({ a: 'c18', b: 'T-19' }, { a: 'd10', b: 'T+9' });
  const nb = { ...emptyNotebook(), answer: '213' };
  assert.equal(s.check(b, nb, SEED).key, 'needMeter');
  b.wires = b.wires.filter((w) => w.a !== 'd10');
  b.dmms[0] = { mode: 'dca', redJack: 'A', red: 'T+9', black: 'b10', fuse: true };
  assert.equal(s.check(b, nb, SEED).key, 'done');
  assert.equal(s.check(b, { ...nb, answer: '50' }, SEED).key, 'answerOff');
  const r47 = boxFor(s, SEED).find((p) => p.kind === 'resistor' && p.ohms === 47)!;
  b.parts[0] = { ...r47, pins: ['a10', 'a14'] };
  assert.equal(s.check(b, nb, SEED).key, 'ledBurnt');
});

test('TC-BENCH-14 series and parallel: four readings within 2% of the real values', () => {
  const s = sheet('pair');
  const [r1, r2] = boxFor(s, SEED).filter((p) => p.kind === 'resistor');
  const [a, c] = [r1.ohms!, r2.ohms!];
  const readings = { r1: a, r2: c, series: a + c, parallel: (a * c) / (a + c) };
  const nb = { ...emptyNotebook(), readings, answer: String((a * c) / (a + c)) };
  assert.equal(s.check(emptyBench(), nb, SEED).key, 'done');
  assert.equal(s.check(emptyBench(), { ...nb, readings: { ...readings, parallel: a + c } }, SEED).key, 'readingOff');
  assert.equal(s.check(emptyBench(), { ...nb, readings: { r1: a } }, SEED).key, 'needReading');
  const b = emptyBench();
  b.parts.push({ ...r1, pins: ['a10', 'a14'] });
  b.dmms[0] = { mode: 'ohm', redJack: 'V', red: 'b10', black: 'b14', fuse: true };
  const got = record(s, simulate(b), emptyNotebook(), 'r1').notebook.readings.r1!;
  assert.ok(Math.abs(got - a) < 0.5, `ohmmeter reads ${got}`);
});

test('TC-BENCH-14 faulty chip: only naming the bad one passes', () => {
  const s = sheet('faulty');
  const bad = boxFor(s, SEED).find((p) => p.fault)!;
  const good = boxFor(s, SEED).find((p) => !p.fault)!;
  assert.equal(boxFor(s, SEED).filter((p) => p.fault).length, 1);
  assert.equal(s.check(emptyBench(), { ...emptyNotebook(), faulty: bad.id }, SEED).key, 'done');
  assert.equal(s.check(emptyBench(), { ...emptyNotebook(), faulty: good.id }, SEED).key, 'notThatOne');
});
