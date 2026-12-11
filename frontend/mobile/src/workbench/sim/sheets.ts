// Lab sheets for the Electronics bench (Skill Labs v3, FR-113): the aim, the box of parts, and a check that tests
// what the student's circuit does, the way a teacher would: flip the switches, watch the LEDs, read the meters.
// Any layout that works passes. Content is a draft until a physics or computer science teacher checks it.
import { checkOhm, resistorPairFor } from '../../labs/engine/circuits.ts';
import { jitter, percentDiff, roundTo } from '../../labs/kit/science.ts';
import { CHIPS, LED_VF, type Bit } from './parts.ts';
import { simulate, type Bench, type Placed, type SimEvent, type SimResult } from './simulate.ts';

export type SheetId = 'ohm' | 'pair' | 'led' | 'faulty' | 'gates' | 'adder' | 'nand';
export type GateName = 'NOT' | 'AND' | 'OR' | 'NAND' | 'XOR';
export const GATES: GateName[] = ['NOT', 'AND', 'OR', 'NAND', 'XOR'];
export type PairLabel = 'r1' | 'r2' | 'series' | 'parallel';
export const PAIR_LABELS: PairLabel[] = ['r1', 'r2', 'series', 'parallel'];

export interface Notebook {
  /** Ohm's law: voltage across and current through the resistor, from the two meters. */
  rows: { v: number; ma: number }[];
  /** Series and parallel: ohmmeter readings by label. */
  readings: Partial<Record<string, number>>;
  /** The student's worked answer (R from the gradient, the LED resistor, the parallel value). */
  answer: string;
  gate?: GateName;
  /** Truth tables the student filled in, by `${gate}:${led}`, rows in order AB = 00, 01, 10, 11. */
  table: Record<string, (Bit | null)[]>;
  /** Gates already checked on the truth-table sheet. */
  passed: string[];
  /** The chip the student says is faulty. */
  faulty?: string;
}
export const emptyNotebook = (): Notebook => ({ rows: [], readings: {}, answer: '', table: {}, passed: [] });

export interface CheckResult {
  ok: boolean;
  /** Message key under labs.bench.result. */
  key: string;
  params?: Record<string, string>;
}

export interface Sheet {
  id: SheetId;
  /** Index in the lab's progress; fixed forever, so saved progress keeps its meaning. */
  level: number;
  topics: string[];
  /** Which supply output the sheet uses. */
  supply: 'fixed' | 'variable';
  /** What the notebook panel shows. */
  notebook: 'ohm' | 'pair' | 'answer' | 'tester' | 'gates' | 'none';
  box: (seed: string) => Placed[];
  check: (bench: Bench, nb: Notebook, seed: string) => CheckResult;
}

const fail = (key: string, params?: Record<string, string>): CheckResult => (params ? { ok: false, key, params } : { ok: false, key });
const OK: CheckResult = { ok: true, key: 'done' };

/** Short names the student sees on the parts: switch A, LED S. */
export const labelOf = (id: string) => (/^[SL][A-Z]$/.test(id) ? id[1] : id);

const resistor = (id: string, nominal: number, ohms = nominal): Placed => ({ id, kind: 'resistor', pins: [], nominal, ohms });
const led = (id: string, colour: Placed['colour']): Placed => ({ id, kind: 'led', pins: [], colour });
const slide = (id: string): Placed => ({ id, kind: 'slide', pins: [], closed: false });
const chip = (id: string, kind: string, extra: Partial<Placed> = {}): Placed => ({ id, kind, pins: [], ...extra });

/** A real resistor is within 5% of its bands; this one is fixed per student. */
function tolerant(seed: string, id: string, nominal: number): Placed {
  return resistor(id, nominal, roundTo(nominal * (1 + 0.04 * jitter(`${seed}:${id}`, 1)), 0.1));
}
const pick = <T,>(list: readonly T[], seed: string, i: number): T =>
  list[Math.min(list.length - 1, Math.floor(((jitter(seed, i) + 1) / 2) * list.length))];

export function boxFor(sheet: Sheet, seed: string): Placed[] {
  return sheet.box(seed);
}

// ---- the logic check -------------------------------------------------------------------------------------------

export interface Row {
  /** The logic level on each switch's middle pin: 1 above 2 V, 0 below 0.8 V, null in between. */
  ins: (Bit | null)[];
  outs: boolean[];
}

/** Tries every position of the input switches and notes what each output LED does. The bench is not changed. */
export function exercise(bench: Bench, inputs: string[], outputs: string[]): { rows: Row[]; events: SimEvent[] } {
  const rows: Row[] = [];
  const events: SimEvent[] = [];
  for (let n = 0; n < 1 << inputs.length; n++) {
    const parts = bench.parts.map((p) => {
      const k = inputs.indexOf(p.id);
      return k >= 0 ? { ...p, closed: ((n >> k) & 1) === 1 } : p;
    });
    const r = simulate({ ...bench, parts });
    events.push(...r.events);
    const level = (id: string): Bit | null => {
      const sw = parts.find((p) => p.id === id)!;
      const v = r.volts(sw.pins[1]) ?? 0;
      return v >= 2 ? 1 : v <= 0.8 ? 0 : null;
    };
    rows.push({ ins: inputs.map(level), outs: outputs.map((id) => (r.leds[id]?.lit ?? 0) > 0.1) });
  }
  return { rows, events };
}

const bitsOf = (ins: (Bit | null)[]) => ins.reduce<number>((acc, b) => acc * 2 + (b ?? 0), 0); // A is the high bit

/** Checks a logic circuit: parts placed, power, switches that really switch, then every output in every row. */
function checkLogic(
  bench: Bench,
  inputs: string[],
  outputs: string[],
  want: (ins: Bit[]) => Bit[],
): CheckResult & { rows?: Row[] } {
  for (const id of [...inputs, ...outputs]) if (!bench.parts.some((p) => p.id === id)) return fail('notPlaced', { part: labelOf(id) });
  if (!bench.psu.on) return fail('powerOff');
  const { rows, events } = exercise(bench, inputs, outputs);
  const burnt = outputs.find((id) => bench.parts.some((p) => p.id === id && p.burnt) || events.some((e) => e.kind === 'led_burnt' && e.part === id));
  if (burnt) return fail('ledBurnt', { part: labelOf(burnt) });
  const cooked = events.find((e) => e.kind === 'chip_burnt');
  if (cooked && 'part' in cooked) return fail('chipBurnt', { part: cooked.part });
  for (let k = 0; k < inputs.length; k++) {
    if (rows.some((r) => r.ins[k] === null)) return fail('switchUnclear', { part: labelOf(inputs[k]) });
  }
  for (let k = 0; k < inputs.length; k++) {
    if (rows.every((r) => r.ins[k] === rows[0].ins[k])) return fail('switchStuck', { part: labelOf(inputs[k]) });
  }
  if (new Set(rows.map((r) => bitsOf(r.ins))).size < rows.length) return fail('switchStuck', { part: labelOf(inputs[0]) });
  for (const r of rows) {
    const expected = want(r.ins as Bit[]);
    const k = outputs.findIndex((_, i) => r.outs[i] !== (expected[i] === 1));
    if (k < 0) continue;
    const dead = events.find((e) => e.kind === 'chip_unpowered');
    if (dead && 'part' in dead) return fail('chipUnpowered', { part: dead.part });
    if (events.some((e) => e.kind === 'output_clash')) return fail('clash');
    return fail('wrongOutput', {
      ins: inputs.map((id, i) => `${labelOf(id)} = ${r.ins[i]}`).join(', '),
      led: labelOf(outputs[k]),
      should: expected[k] === 1 ? 'on' : 'off',
    });
  }
  return { ...OK, rows };
}
const plain = ({ ok, key, params }: CheckResult): CheckResult => (params ? { ok, key, params } : { ok, key });

const GATE_FN: Record<GateName, (b: Bit[]) => Bit> = {
  NOT: ([a]) => (a ? 0 : 1),
  AND: ([a, b]) => (a && b ? 1 : 0),
  OR: ([a, b]) => (a || b ? 1 : 0),
  NAND: ([a, b]) => (a && b ? 0 : 1),
  XOR: ([a, b]) => (a !== b ? 1 : 0),
};
export const gateInputs = (g: GateName) => (g === 'NOT' ? ['SA'] : ['SA', 'SB']);
/** The right truth table, rows in order A (or AB) = 0, 1 (00, 01, 10, 11). */
export const gateTable = (g: GateName): Bit[] =>
  Array.from({ length: g === 'NOT' ? 2 : 4 }, (_, n) => GATE_FN[g](g === 'NOT' ? [n as Bit] : [(n >> 1) as Bit, (n & 1) as Bit]));

// ---- the sheets ------------------------------------------------------------------------------------------------

export const SHEETS: Sheet[] = [
  {
    id: 'ohm',
    level: 0,
    topics: ['electrical_wiring'],
    supply: 'variable',
    notebook: 'ohm',
    box: (seed) => [tolerant(seed, 'R1', pick([1000, 1500, 2200, 3300, 4700], `${seed}:ohm`, 0))],
    check: (_b, nb) => {
      const rows = nb.rows.map((r) => ({ supply: r.v, volts: r.v, milliamps: r.ma, fault: null }));
      const { state } = checkOhm(rows, Number(nb.answer));
      return state === 'done' ? OK : fail(state);
    },
  },
  {
    id: 'pair',
    level: 1,
    topics: ['electrical_wiring'],
    supply: 'variable',
    notebook: 'pair',
    box: (seed) => resistorPairFor(seed).map((r, i) => resistor(`R${i + 1}`, r.nominal, r.actual)),
    check: (_b, nb, seed) => {
      const [r1, r2] = resistorPairFor(seed).map((r) => r.actual);
      const truth: Record<PairLabel, number> = { r1, r2, series: r1 + r2, parallel: (r1 * r2) / (r1 + r2) };
      for (const label of PAIR_LABELS) {
        const got = nb.readings[label];
        if (got === undefined) return fail('needReading', { what: label });
        if (percentDiff(got, truth[label]) > 2) return fail('readingOff', { what: label });
      }
      const { r1: m1, r2: m2 } = nb.readings as Record<PairLabel, number>;
      return percentDiff(Number(nb.answer), (m1 * m2) / (m1 + m2)) <= 2 ? OK : fail('answerOff');
    },
  },
  {
    id: 'led',
    level: 3,
    topics: ['electrical_wiring'],
    supply: 'fixed',
    notebook: 'answer',
    box: () => [led('D1', 'red'), led('D2', 'red'), led('D3', 'red'), ...[47, 100, 220, 330, 1000].map((o, i) => resistor(`R${i + 1}`, o))],
    check: (bench, nb) => {
      if (!bench.psu.on) return fail('powerOff');
      const r = simulate(bench);
      if (r.events.some((e) => e.kind === 'led_burnt')) return fail('ledBurnt', { part: 'LED' });
      const lit = Object.values(r.leds).find((l) => l.current >= 0.01 && l.current <= 0.02);
      if (!lit) return fail(Object.values(r.leds).some((l) => l.lit > 0) ? 'ledCurrentOff' : 'ledDark');
      const metered = r.dmms.some((d, i) => bench.dmms[i].mode === 'dca' && d.value !== null && percentDiff(d.value, lit.current) <= 5);
      if (!metered) return fail('needMeter');
      // R = (supply - LED voltage) / current, for 15 mA from 5 V
      return percentDiff(Number(nb.answer), (5 - LED_VF.red) / 0.015) <= 10 ? OK : fail('answerOff');
    },
  },
  {
    id: 'faulty',
    level: 4,
    topics: ['computer_systems'],
    supply: 'fixed',
    notebook: 'tester',
    box: (seed) => {
      const bad = Math.floor(((jitter(`${seed}:faulty`, 0) + 1) / 2) * 3.999);
      const gate = Math.floor(((jitter(`${seed}:faulty`, 1) + 1) / 2) * 3.999);
      return [0, 1, 2, 3].map((i) =>
        chip(`U${i + 1}`, '74LS08', i === bad ? { fault: { gate, stuck: jitter(`${seed}:faulty`, 2) > 0 ? 1 : 0 } } : {}),
      );
    },
    check: (_b, nb, seed) => {
      if (!nb.faulty) return fail('needFaulty');
      const bad = SHEETS.find((s) => s.id === 'faulty')!.box(seed).find((p) => p.fault)!;
      return nb.faulty === bad.id ? OK : fail('notThatOne');
    },
  },
  {
    id: 'gates',
    level: 5,
    topics: ['computer_systems', 'algorithms'],
    supply: 'fixed',
    notebook: 'gates',
    box: () => [
      chip('U1', '74LS00'), chip('U2', '74LS04'), chip('U3', '74LS08'), chip('U4', '74LS32'), chip('U5', '74LS86'),
      slide('SA'), slide('SB'), led('LY', 'green'), resistor('R1', 330),
    ],
    check: (bench, nb) => {
      const gate = nb.gate;
      if (!gate) return fail('pickGate');
      const res = checkLogic(bench, gateInputs(gate), ['LY'], (ins) => [GATE_FN[gate](ins)]);
      if (!res.ok) return plain(res);
      const written = nb.table[`${gate}:LY`] ?? [];
      const right = gateTable(gate);
      if (written.length < right.length || written.some((b) => b === null)) return fail('tableEmpty');
      if (right.some((b, i) => written[i] !== b)) return fail('tableWrong');
      const passed = new Set([...nb.passed, gate]);
      return GATES.every((g) => passed.has(g)) ? OK : { ok: true, key: 'gateDone', params: { gate } };
    },
  },
  {
    id: 'adder',
    level: 6,
    topics: ['computer_systems'],
    supply: 'fixed',
    notebook: 'none',
    box: () => [chip('U1', '74LS86'), chip('U2', '74LS08'), slide('SA'), slide('SB'), led('LS', 'red'), led('LC', 'yellow'), resistor('R1', 330), resistor('R2', 330)],
    check: (bench) => plain(checkLogic(bench, ['SA', 'SB'], ['LS', 'LC'], ([a, b]) => [a !== b ? 1 : 0, a && b ? 1 : 0])),
  },
  {
    id: 'nand',
    level: 7,
    topics: ['computer_systems'],
    supply: 'fixed',
    notebook: 'none',
    box: () => [chip('U1', '74LS00'), chip('U2', '74LS00'), slide('SA'), slide('SB'), led('LY', 'green'), resistor('R1', 330)],
    check: (bench) => plain(checkLogic(bench, ['SA', 'SB'], ['LY'], ([a, b]) => [a || b ? 1 : 0])),
  },
];

// ---- recording readings ----------------------------------------------------------------------------------------

/** Writes what the meters show into the notebook, like a student copying readings into a table. */
export function record(sheet: Sheet, r: SimResult, nb: Notebook, label?: string): { notebook: Notebook; problem?: string } {
  const meters = r.bench.dmms.map((d, i) => ({ mode: d.mode, reading: r.dmms[i] }));
  if (sheet.notebook === 'ohm') {
    const v = meters.find((m) => m.mode === 'dcv');
    const a = meters.find((m) => m.mode === 'dca');
    if (!v || !a) return { notebook: nb, problem: 'needBothMeters' };
    if (a.reading.warning === 'fuse') return { notebook: nb, problem: 'fuse' };
    if (v.reading.value === null || a.reading.value === null) return { notebook: nb, problem: 'noReading' };
    const row = { v: Number(v.reading.display), ma: roundTo(a.reading.value * 1000, 0.01) };
    return { notebook: { ...nb, rows: [...nb.rows, row] } };
  }
  const o = meters.find((m) => m.mode === 'ohm');
  if (!o) return { notebook: nb, problem: 'needOhmMeter' };
  if (o.reading.warning === 'live') return { notebook: nb, problem: 'meterLive' };
  if (o.reading.value === null || !label) return { notebook: nb, problem: 'noReading' };
  return { notebook: { ...nb, readings: { ...nb.readings, [label]: roundTo(o.reading.value, 0.1) } } };
}

export const isChip = (kind: string) => kind in CHIPS;
