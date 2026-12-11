// The Electronics bench simulation (Skill Labs v3): what the parts, wires, bench supply, DMM and 74LS chips on a
// breadboard actually do. Pure, so node tests run it; the bench screen calls it after every change.
//
// One call settles the circuit: LEDs switch on and off, the supply goes into current limit, chips read their
// inputs and drive their outputs, until nothing changes. Damage is real and stays: an LED or a resistor past its
// limit, a chip on more than 7 V, the DMM's fuse.
import { stripOf } from './breadboard.ts';
import {
  CHIPS,
  LED_FULL_AMPS,
  LED_MAX_AMPS,
  LED_VF,
  TTL,
  gateOutput,
  type Bit,
  type Fault,
  type LedColour,
} from './parts.ts';
import { solve, type Element } from './solver.ts';

export type Terminal = 'PSU5+' | 'PSUV+' | 'PSU-';

export interface Placed {
  id: string;
  /** 'resistor' | 'led' | 'switch' | 'button' | 'slide' | a chip name such as '74LS08'. A slide switch has 3 pins:
   *  the middle one joins pin 1 when off and pin 3 when on. */
  kind: string;
  /** The hole each pin sits in; for chips, pin n is pins[n - 1]. */
  pins: string[];
  /** The real resistance; nominal is what the colour bands say (5% tolerance). */
  ohms?: number;
  nominal?: number;
  colour?: LedColour;
  /** A switch that is on, or a button being pressed. */
  closed?: boolean;
  burnt?: boolean;
  fault?: Fault;
}
export interface Wire {
  a: string;
  b: string;
  colour?: string;
}
export interface Lead {
  terminal: Terminal;
  hole: string;
}
export type DmmMode = 'off' | 'dcv' | 'dca' | 'ohm' | 'continuity' | 'diode';
export interface Dmm {
  mode: DmmMode;
  /** Which socket the red lead is in: V for volts and ohms, A for current (through a 0.1 ohm shunt and a fuse). */
  redJack: 'V' | 'A';
  red: string | null;
  black: string | null;
  fuse: boolean;
}
export interface Psu {
  on: boolean;
  /** The variable channel (0-15 V) and its current limit; the fixed channel is 5 V with a 1 A limit. */
  varVolts: number;
  varLimit: number;
}
export interface Bench {
  parts: Placed[];
  wires: Wire[];
  leads: Lead[];
  psu: Psu;
  /** Two multimeters, so one can be the ammeter and one the voltmeter. */
  dmms: Dmm[];
}

export function emptyBench(): Bench {
  return {
    parts: [],
    wires: [],
    leads: [],
    psu: { on: false, varVolts: 0, varLimit: 1 },
    dmms: [newDmm(), newDmm()],
  };
}

export function newDmm(): Dmm {
  return { mode: 'off', redJack: 'V', red: null, black: null, fuse: true };
}

export function part(id: string, kind: string, pins: string[], extra: Partial<Placed> = {}): Placed {
  return { id, kind, pins, ...extra };
}

export type SimEvent =
  | { kind: 'led_burnt'; part: string }
  | { kind: 'resistor_burnt'; part: string }
  | { kind: 'chip_burnt'; part: string }
  | { kind: 'chip_unpowered'; part: string }
  | { kind: 'output_clash'; part: string; pin: number }
  | { kind: 'dmm_fuse'; meter: number }
  | { kind: 'supply_limit'; channel: 'fixed' | 'variable' }
  | { kind: 'unsettled' };

export interface ChannelReading {
  v: number;
  i: number;
  cc: boolean;
}
export interface DmmReading {
  display: string;
  unit: string;
  value: number | null;
  warning?: 'live' | 'fuse';
  beep?: boolean;
}
export interface SimResult {
  volts: (hole: string) => number | null;
  /** Electrical node of a hole, so the screen can light up everything joined to it. */
  netOf: (hole: string) => string;
  leds: Record<string, { current: number; lit: number; burnt: boolean }>;
  chips: Record<string, { powered: boolean; burnt: boolean; outputs: Record<number, Bit | null> }>;
  psu: { fixed: ChannelReading; variable: ChannelReading };
  dmms: DmmReading[];
  events: SimEvent[];
  /** The bench after this step: damaged parts and a blown fuse stay that way. */
  bench: Bench;
}

const SUPPLY_G = 200; // 5 milliohm output resistance
const FIXED_V = 5;
const FIXED_LIMIT = 1;
const SWITCH_G = 20; // 50 milliohm contact
const LED_G = 1 / 15;
const OFF_G = 1e-9;
const SHUNT_G = 10; // 0.1 ohm
const METER_V_G = 1e-7; // 10 megohm input
const DMM_FUSE_A = 0.4;
const RESISTOR_MAX_W = 0.5; // a 1/4 W resistor smokes at about twice its rating

/** Union-find over strips, supply terminals and probe tips. */
class Nets {
  private parent = new Map<string, string>();
  find(x: string): string {
    let p = this.parent.get(x) ?? x;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }
  join(a: string, b: string) {
    const [ra, rb] = [this.find(a), this.find(b)];
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function buildNets(bench: Bench): Nets {
  const nets = new Nets();
  for (const w of bench.wires) nets.join(stripOf(w.a), stripOf(w.b));
  for (const l of bench.leads) nets.join(l.terminal, stripOf(l.hole));
  return nets;
}

interface State {
  ledOn: Map<string, boolean>;
  cc: { fixed: boolean; variable: boolean };
  outs: Map<string, Bit | null>; // `${chipId}:${pin}`
}

interface Config {
  supplies: boolean;
  chips: boolean;
  extra: Element[];
}

/** Elements for the circuit in one state. */
function elements(bench: Bench, net: (h: string) => string, s: State, cfg: Config): Element[] {
  const els: Element[] = [...cfg.extra];
  const g = (a: string, b: string, cond: number) => els.push({ t: 'G', a, b, g: cond });
  const i = (a: string, b: string, amps: number) => els.push({ t: 'I', a, b, i: amps });
  /** A source of v volts (relative to node `ref`) with output conductance cond, as its Norton equivalent. */
  const source = (out: string, ref: string, v: number, cond: number) => {
    g(out, ref, cond);
    i(ref, out, v * cond);
  };

  if (cfg.supplies && bench.psu.on) {
    const com = 'PSU-';
    if (s.cc.fixed) i(com, 'PSU5+', FIXED_LIMIT);
    else source('PSU5+', com, FIXED_V, SUPPLY_G);
    if (s.cc.variable) i(com, 'PSUV+', bench.psu.varLimit);
    else source('PSUV+', com, bench.psu.varVolts, SUPPLY_G);
  }

  for (const p of bench.parts) {
    if (p.burnt) continue;
    if (p.kind === 'resistor') g(net(p.pins[0]), net(p.pins[1]), 1 / (p.ohms ?? 1000));
    else if (p.kind === 'switch' || p.kind === 'button') {
      if (p.closed) g(net(p.pins[0]), net(p.pins[1]), SWITCH_G);
    } else if (p.kind === 'slide') {
      g(net(p.pins[1]), net(p.pins[p.closed ? 2 : 0]), SWITCH_G);
    } else if (p.kind === 'led') {
      const [a, k] = [net(p.pins[0]), net(p.pins[1])];
      if (s.ledOn.get(p.id)) source(a, k, LED_VF[p.colour ?? 'red'], LED_G); // conducting: Va - Vk = Vf plus 15 ohms
      else g(a, k, OFF_G);
    } else if (CHIPS[p.kind]) {
      const def = CHIPS[p.kind];
      const pin = (n: number) => net(p.pins[n - 1]);
      const [vcc, gnd] = [pin(def.vcc), pin(def.gnd)];
      g(vcc, gnd, 1 / def.quiescentOhms);
      for (const gate of def.gates) {
        for (const n of gate.ins) g(pin(n), vcc, 1 / TTL.rInput); // TTL inputs pull up: a floating input reads HIGH
        const bit = cfg.chips ? s.outs.get(`${p.id}:${gate.out}`) : null;
        if (bit === 1) source(pin(gate.out), gnd, TTL.voh, 1 / TTL.rOutHigh);
        else if (bit === 0) source(pin(gate.out), gnd, TTL.vol, 1 / TTL.rOutLow);
      }
    }
  }
  return els;
}

/** Current from anode to cathode: g (Vak - Vf) when conducting, a tiny leak when off. */
function ledCurrent(vak: number, vf: number, on: boolean) {
  return on ? LED_G * (vak - vf) : OFF_G * vak;
}

interface Settled {
  v: Map<string, number>;
  s: State;
  settled: boolean;
}

/** Repeats the solve until LEDs, supply limits and chip outputs stop changing. */
function settle(bench: Bench, nets: Nets, cfg: Config, start?: State): Settled {
  const net = (h: string) => nets.find(stripOf(h));
  const s: State = start ?? { ledOn: new Map(), cc: { fixed: false, variable: false }, outs: new Map() };
  const nodes = new Set<string>(['PSU-', nets.find('PSU-'), nets.find('PSU5+'), nets.find('PSUV+')]);
  const node = (x: string) => nets.find(x);
  for (const p of bench.parts) for (const h of p.pins) nodes.add(net(h));
  for (const e of cfg.extra) nodes.add(e.a).add(e.b);
  const ground = node('PSU-');
  const mapEl = (e: Element): Element => ({ ...e, a: node(e.a), b: node(e.b) });

  let v = new Map<string, number>();
  for (let round = 0; round < 60; round++) {
    v = solve([...nodes].map(node), ground, elements(bench, net, s, cfg).map(mapEl));
    const V = (x: string) => v.get(node(x)) ?? 0;
    let changed = false;

    for (const p of bench.parts) {
      if (p.kind !== 'led' || p.burnt) continue;
      const vf = LED_VF[p.colour ?? 'red'];
      const on = s.ledOn.get(p.id) ?? false;
      const vak = V(net(p.pins[0])) - V(net(p.pins[1]));
      const next = on ? ledCurrent(vak, vf, on) > 0 : vak > vf;
      if (next !== on) {
        s.ledOn.set(p.id, next);
        changed = true;
      }
    }

    if (cfg.supplies && bench.psu.on) {
      for (const [ch, term, volts, limit] of [
        ['fixed', 'PSU5+', FIXED_V, FIXED_LIMIT],
        ['variable', 'PSUV+', bench.psu.varVolts, bench.psu.varLimit],
      ] as const) {
        const vout = V(term) - V('PSU-');
        const cc = s.cc[ch];
        const amps = cc ? limit : SUPPLY_G * (volts - vout);
        const next = cc ? vout < volts : amps > limit;
        if (next !== cc) {
          s.cc[ch] = next;
          changed = true;
        }
      }
    }

    if (cfg.chips) {
      for (const p of bench.parts) {
        const def = CHIPS[p.kind];
        if (!def) continue;
        const pin = (n: number) => V(net(p.pins[n - 1]));
        const gnd = pin(def.gnd);
        const powered = !p.burnt && pin(def.vcc) - gnd >= TTL.vccMin;
        def.gates.forEach((gate, gi) => {
          const bits = gate.ins.map((n) => (pin(n) - gnd <= TTL.vil ? 0 : 1) as Bit);
          const next = powered ? gateOutput(def, gi, bits, p.fault) : null;
          const key = `${p.id}:${gate.out}`;
          if ((s.outs.get(key) ?? null) !== next) {
            s.outs.set(key, next);
            changed = true;
          }
        });
      }
    }
    if (!changed) return { v, s, settled: true };
  }
  return { v, s, settled: false };
}

function fmt(value: number, digits: number) {
  return value.toFixed(digits);
}

export function simulate(input: Bench): SimResult {
  let bench: Bench = JSON.parse(JSON.stringify(input)); // plain data; structuredClone may be missing on Hermes
  const events: SimEvent[] = [];

  // Damage changes the circuit, so settle again until nothing new breaks (each part can break only once).
  for (let pass = 0; pass < 8; pass++) {
    const nets = buildNets(bench);
    const net = (h: string) => nets.find(stripOf(h));
    const meter = meterElements(bench, net);
    const { v } = settle(bench, nets, { supplies: true, chips: true, extra: meter });
    const V = (x: string) => v.get(nets.find(x)) ?? 0;
    let broke = false;
    const parts = bench.parts.map((p) => {
      if (p.burnt) return p;
      const [a, b] = [V(net(p.pins[0] ?? 'a1')), V(net(p.pins[1] ?? 'a1'))];
      if (p.kind === 'led' && LED_G * (a - b - LED_VF[p.colour ?? 'red']) > LED_MAX_AMPS) {
        events.push({ kind: 'led_burnt', part: p.id });
        broke = true;
        return { ...p, burnt: true };
      }
      if (p.kind === 'resistor' && (a - b) ** 2 / (p.ohms ?? 1000) > RESISTOR_MAX_W) {
        events.push({ kind: 'resistor_burnt', part: p.id });
        broke = true;
        return { ...p, burnt: true };
      }
      const def = CHIPS[p.kind];
      if (def && V(net(p.pins[def.vcc - 1])) - V(net(p.pins[def.gnd - 1])) > TTL.vccMax) {
        events.push({ kind: 'chip_burnt', part: p.id });
        broke = true;
        return { ...p, burnt: true };
      }
      return p;
    });
    const dmms = bench.dmms.map((dmm, meter) => {
      if (!dmm.fuse || dmm.redJack !== 'A' || !dmm.red || !dmm.black) return dmm;
      if (Math.abs(SHUNT_G * (V(net(dmm.red)) - V(net(dmm.black)))) <= DMM_FUSE_A) return dmm;
      events.push({ kind: 'dmm_fuse', meter });
      broke = true;
      return { ...dmm, fuse: false };
    });
    bench = { ...bench, parts, dmms };
    if (!broke) break;
  }

  const nets = buildNets(bench);
  const net = (h: string) => nets.find(stripOf(h));
  const { v, s, settled } = settle(bench, nets, { supplies: true, chips: true, extra: meterElements(bench, net) });
  if (!settled) events.push({ kind: 'unsettled' });
  const V = (x: string) => v.get(nets.find(x)) ?? 0;

  const leds: SimResult['leds'] = {};
  const chips: SimResult['chips'] = {};
  for (const p of bench.parts) {
    if (p.kind === 'led') {
      const on = !p.burnt && (s.ledOn.get(p.id) ?? false);
      const current = !on ? 0 : Math.max(0, ledCurrent(V(net(p.pins[0])) - V(net(p.pins[1])), LED_VF[p.colour ?? 'red'], true));
      leds[p.id] = { current, lit: p.burnt ? 0 : Math.min(1, current / LED_FULL_AMPS), burnt: !!p.burnt };
    }
    const def = CHIPS[p.kind];
    if (def) {
      const outputs: Record<number, Bit | null> = {};
      for (const gate of def.gates) outputs[gate.out] = s.outs.get(`${p.id}:${gate.out}`) ?? null;
      const powered = !p.burnt && V(net(p.pins[def.vcc - 1])) - V(net(p.pins[def.gnd - 1])) >= TTL.vccMin;
      chips[p.id] = { powered, burnt: !!p.burnt, outputs };
      if (!powered && !p.burnt) events.push({ kind: 'chip_unpowered', part: p.id });
    }
  }

  // Two outputs on one node that disagree fight each other (on real chips this overheats them).
  const driven = new Map<string, { part: string; pin: number; bit: Bit }>();
  for (const p of bench.parts) {
    const def = CHIPS[p.kind];
    if (!def) continue;
    for (const gate of def.gates) {
      const bit = s.outs.get(`${p.id}:${gate.out}`);
      if (bit === null || bit === undefined) continue;
      const n = net(p.pins[gate.out - 1]);
      const other = driven.get(n);
      if (other && other.bit !== bit) events.push({ kind: 'output_clash', part: p.id, pin: gate.out });
      else driven.set(n, { part: p.id, pin: gate.out, bit });
    }
  }

  const channel = (term: string, volts: number, limit: number, cc: boolean): ChannelReading => {
    if (!bench.psu.on) return { v: 0, i: 0, cc: false };
    const vout = V(term) - V('PSU-');
    return { v: vout, i: cc ? limit : Math.max(0, SUPPLY_G * (volts - vout)), cc };
  };
  const psu = {
    fixed: channel('PSU5+', FIXED_V, FIXED_LIMIT, s.cc.fixed),
    variable: channel('PSUV+', bench.psu.varVolts, bench.psu.varLimit, s.cc.variable),
  };
  if (psu.fixed.cc) events.push({ kind: 'supply_limit', channel: 'fixed' });
  if (psu.variable.cc) events.push({ kind: 'supply_limit', channel: 'variable' });

  return {
    volts: (hole) => V(net(hole)),
    netOf: net,
    leds,
    chips,
    psu,
    dmms: bench.dmms.map((d) => readDmm(bench, d, nets, V)),
    events,
    bench,
  };
}

/** How the DMM loads the circuit while it measures volts or amps. */
function meterElements(bench: Bench, net: (h: string) => string): Element[] {
  return bench.dmms.flatMap((d): Element[] => {
    if (!d.red || !d.black) return [];
    const [r, b] = [net(d.red), net(d.black)];
    if (d.redJack === 'A') return d.fuse ? [{ t: 'G', a: r, b, g: SHUNT_G }] : [];
    return d.mode === 'dcv' ? [{ t: 'G', a: r, b, g: METER_V_G }] : [];
  });
}

function readDmm(bench: Bench, d: Dmm, nets: Nets, V: (x: string) => number): DmmReading {
  if (d.mode === 'off') return { display: '', unit: '', value: null };
  const net = (h: string) => nets.find(stripOf(h));
  const diff = d.red && d.black ? V(net(d.red)) - V(net(d.black)) : 0;
  if (d.mode === 'dcv') return { display: fmt(diff, Math.abs(diff) < 20 ? 2 : 1), unit: 'V', value: diff };
  if (d.mode === 'dca') {
    if (d.redJack !== 'A') return { display: '0.00', unit: 'mA', value: 0 };
    if (!d.fuse) return { display: '0.00', unit: 'mA', value: 0, warning: 'fuse' };
    const amps = SHUNT_G * diff;
    return Math.abs(amps) < 0.2
      ? { display: fmt(amps * 1000, 2), unit: 'mA', value: amps }
      : { display: fmt(amps, 3), unit: 'A', value: amps };
  }

  // Ohms, continuity and diode test push their own small current, so the circuit must be dead.
  const unit = d.mode === 'diode' ? 'V' : 'Ω';
  if (!d.red || !d.black) return { display: 'OL', unit, value: null };
  if (bench.psu.on && Math.abs(diff) > 0.02) return { display: '----', unit, value: null, warning: 'live' };
  const [r, b] = [net(d.red), net(d.black)];
  if (d.mode === 'diode') {
    const g = 1 / 1200;
    const extra: Element[] = [
      { t: 'G', a: r, b, g },
      { t: 'I', a: b, b: r, i: 3 * g },
    ];
    const { v } = settle(bench, nets, { supplies: false, chips: false, extra });
    const volts = (v.get(nets.find(r)) ?? 0) - (v.get(nets.find(b)) ?? 0);
    return volts >= 2.9 ? { display: 'OL', unit, value: null } : { display: fmt(volts, 3), unit, value: volts };
  }
  const test = 1e-6;
  const { v } = settle(bench, nets, { supplies: false, chips: false, extra: [{ t: 'I', a: b, b: r, i: test }] });
  const ohms = ((v.get(nets.find(r)) ?? 0) - (v.get(nets.find(b)) ?? 0)) / test;
  if (ohms > 40e6) return { display: 'OL', unit, value: null };
  const beep = d.mode === 'continuity' && ohms < 50;
  if (ohms < 1000) return { display: fmt(ohms, 1), unit: 'Ω', value: ohms, beep };
  if (ohms < 1e6) return { display: fmt(ohms / 1000, 2), unit: 'kΩ', value: ohms, beep };
  return { display: fmt(ohms / 1e6, 2), unit: 'MΩ', value: ohms, beep };
}
