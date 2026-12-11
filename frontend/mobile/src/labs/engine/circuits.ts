// Circuits bench (Skill Labs v2, FR-113): the physics behind three practicals.
// 1 Ohm's law with an ammeter and a voltmeter; 2 resistors in series and parallel; 3 charging a capacitor.
// Topics: electric_fields (capacitors), electrical_wiring, solar_power (concepts.json). Content is a draft
// until a physics teacher checks it.
import { fitLine, jitter, percentDiff, roundTo } from '../kit/science.ts';

export type Placement = 'series' | 'parallel';
export interface MeterSetup {
  ammeter: Placement;
  voltmeter: Placement;
}
export const CORRECT_SETUP: MeterSetup = { ammeter: 'series', voltmeter: 'parallel' };

export interface Resistor {
  /** The value the colour bands show. */
  nominal: number;
  /** The real value, within the 5% tolerance of a gold band. */
  actual: number;
}

export const BAND_COLOURS = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'] as const;
export type BandColour = (typeof BAND_COLOURS)[number] | 'gold';

const pick = <T,>(list: readonly T[], seed: string, i: number): T =>
  list[Math.min(list.length - 1, Math.floor(((jitter(seed, i) + 1) / 2) * list.length))];

/** Four-band code: two digits, a multiplier, and gold for 5% tolerance. */
export function bands(ohms: number): BandColour[] {
  const e = Math.floor(Math.log10(ohms)) - 1;
  const d = Math.round(ohms / 10 ** e);
  return [BAND_COLOURS[Math.floor(d / 10)], BAND_COLOURS[d % 10], BAND_COLOURS[e], 'gold'];
}

/** The right value and two easy slips (multiplier one band off), smallest first. */
export function bandOptions(nominal: number): number[] {
  return [nominal / 10, nominal, nominal * 10];
}

export function resistorFor(seed: string): Resistor {
  const nominal = pick([100, 150, 220, 330, 470], `${seed}:ohm`, 0);
  return { nominal, actual: roundTo(nominal * (1 + 0.04 * jitter(`${seed}:ohm`, 1)), 0.1) };
}

export interface Reading {
  supply: number;
  volts: number;
  milliamps: number;
  /** fuse: the ammeter shorted the resistor; noCurrent: the voltmeter is in the loop and blocks the current. */
  fault: null | 'fuse' | 'noCurrent';
}

const AMMETER_OHMS = 0.5;
const VOLTMETER_OHMS = 10e6;

/** What the two meters show for one supply setting. */
export function readMeters(setup: MeterSetup, supply: number, r: Resistor, seed: string, i: number): Reading {
  if (supply === 0) return { supply, volts: 0, milliamps: 0, fault: null };
  if (setup.voltmeter === 'series') {
    const amps = supply / (VOLTMETER_OHMS + r.actual);
    return { supply, volts: roundTo(supply * (VOLTMETER_OHMS / (VOLTMETER_OHMS + r.actual)), 0.01), milliamps: roundTo(amps * 1000, 0.1), fault: 'noCurrent' };
  }
  if (setup.ammeter === 'parallel') return { supply, volts: 0, milliamps: 0, fault: 'fuse' };
  const amps = supply / (r.actual + AMMETER_OHMS);
  return {
    supply,
    volts: roundTo(amps * r.actual * (1 + 0.004 * jitter(`${seed}:v`, i)), 0.01),
    milliamps: roundTo(amps * 1000 * (1 + 0.006 * jitter(`${seed}:i`, i)), 0.1),
    fault: null,
  };
}

export type OhmState = 'needReadings' | 'needSpread' | 'offGraph' | 'done';

/** Five good readings over at least 6 V, and a resistance within 5% of the graph's gradient. */
export function checkOhm(rows: readonly Reading[], answer: number): { state: OhmState; fitted: number | null } {
  const good = rows.filter((r) => r.fault === null && r.milliamps > 0);
  if (good.length < 5) return { state: 'needReadings', fitted: null };
  const vs = good.map((r) => r.volts);
  if (Math.max(...vs) - Math.min(...vs) < 6) return { state: 'needSpread', fitted: null };
  const fit = fitLine(good.map((r) => ({ x: r.milliamps / 1000, y: r.volts })));
  if (!fit) return { state: 'needReadings', fitted: null };
  return { state: percentDiff(answer, fit.slope) <= 5 ? 'done' : 'offGraph', fitted: fit.slope };
}

export const seriesR = (a: number, b: number) => a + b;
export const parallelR = (a: number, b: number) => (a * b) / (a + b);

export function resistorPairFor(seed: string): [Resistor, Resistor] {
  const list = [100, 150, 220, 330, 470, 680];
  const i = list.indexOf(pick(list, `${seed}:pair`, 0));
  const j = (i + 1 + Math.floor(((jitter(`${seed}:pair`, 1) + 1) / 2) * 4.99)) % list.length;
  const make = (nominal: number, k: number): Resistor => ({
    nominal,
    actual: roundTo(nominal * (1 + 0.04 * jitter(`${seed}:pair`, k)), 0.1),
  });
  return [make(list[i], 2), make(list[j], 3)];
}

/** What the ohmmeter shows across the pair. */
export function measurePair(pair: readonly [Resistor, Resistor], kind: 'series' | 'parallel', seed: string): number {
  const [a, b] = [pair[0].actual, pair[1].actual];
  const value = kind === 'series' ? seriesR(a, b) : parallelR(a, b);
  return roundTo(value * (1 + 0.003 * jitter(`${seed}:meter`, kind === 'series' ? 0 : 1)), 0.1);
}

/** Predictions from the marked values, each within 2%. */
export function checkPair(pair: readonly [Resistor, Resistor], series: number, parallel: number) {
  const [a, b] = [pair[0].nominal, pair[1].nominal];
  if (percentDiff(series, seriesR(a, b)) > 2) return { state: 'seriesOff' as const };
  if (percentDiff(parallel, parallelR(a, b)) > 2) return { state: 'parallelOff' as const };
  return { state: 'done' as const };
}

export interface Capacitor {
  ohms: number;
  farads: number;
  supply: number;
}

export function capacitorFor(seed: string): Capacitor {
  const rc = pick(
    [
      // Time constants of about 50-100 s, slow enough to read a voltmeter by hand, as in a school practical.
      { ohms: 100_000, farads: 470e-6 },
      { ohms: 220_000, farads: 220e-6 },
      { ohms: 47_000, farads: 1000e-6 },
      { ohms: 100_000, farads: 1000e-6 },
    ],
    `${seed}:cap`,
    0,
  );
  return { ...rc, supply: pick([6, 9], `${seed}:cap`, 1) };
}

/** V = V0 (1 - e^(-t/RC)) */
export const capacitorVolts = (c: Capacitor, t: number) => c.supply * (1 - Math.exp(-t / (c.ohms * c.farads)));

/** The voltmeter's reading at time t (0.01 V resolution, a little noise). */
export const capacitorReading = (c: Capacitor, t: number, seed: string, i: number) =>
  roundTo(capacitorVolts(c, t) * (1 + 0.004 * jitter(`${seed}:cv`, i)), 0.01);

/** Six readings reaching at least 2 RC, and a time constant within 10% of R x C. */
export function checkCapacitor(c: Capacitor, rows: readonly { t: number; v: number }[], answer: number) {
  const tau = c.ohms * c.farads;
  if (rows.length < 6) return { state: 'needReadings' as const, tau };
  if (Math.max(...rows.map((r) => r.t)) < 2 * tau) return { state: 'needLonger' as const, tau };
  return { state: percentDiff(answer, tau) <= 10 ? ('done' as const) : ('off' as const), tau };
}
