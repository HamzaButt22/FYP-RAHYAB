// Ustad Tariq's Circuit Guide (Skill Labs, TC-BENCH-15): offline, rule-based hints for the Electronics bench.
// It looks only at how the board is wired (no network, no AI, no data leaves the phone) and names the first
// problem a teacher would point at, in this order: a short circuit, a burnt or unprotected LED, then a loop that
// is not closed (a gap, an LED the wrong way round, a switch that is off). The words are in en.json, bench.tariq.
import { stripOf } from './breadboard.ts';
import { CHIPS } from './parts.ts';
import type { Bench, Placed } from './simulate.ts';

export type TariqHint =
  | 'empty'
  | 'noLeads'
  | 'short'
  | 'ledBurnt'
  | 'noResistor'
  | 'open'
  | 'ledBackwards'
  | 'switchOpen'
  | 'supplyOff'
  | 'ok';

const PLUS = ['PSU5+', 'PSUV+'] as const;
const MINUS = 'PSU-';

/** Union-find of everything joined with (almost) no resistance: wires, supply leads and closed switches. */
function zeroOhmNets(bench: Bench): (x: string) => string {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const root = find(p);
    parent.set(x, root);
    return root;
  };
  const join = (a: string, b: string) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const w of bench.wires) join(stripOf(w.a), stripOf(w.b));
  for (const l of bench.leads) join(l.terminal, stripOf(l.hole));
  for (const p of bench.parts) {
    if (p.burnt) continue;
    if ((p.kind === 'switch' || p.kind === 'button') && p.closed) join(stripOf(p.pins[0]), stripOf(p.pins[1]));
    if (p.kind === 'slide') join(stripOf(p.pins[1]), stripOf(p.pins[p.closed ? 2 : 0]));
  }
  return find;
}

type Edge = { from: string; to: string; oneWay: boolean };

/** The parts that let current through, as edges between nets. LEDs only pass current from anode to cathode. */
function edges(bench: Bench, net: (x: string) => string, openSwitches: boolean): Edge[] {
  const out: Edge[] = [];
  const pin = (p: Placed, i: number) => net(stripOf(p.pins[i]));
  for (const p of bench.parts) {
    if (p.burnt) continue;
    if (p.kind === 'resistor') out.push({ from: pin(p, 0), to: pin(p, 1), oneWay: false });
    else if (p.kind === 'led') out.push({ from: pin(p, 0), to: pin(p, 1), oneWay: true });
    else if ((p.kind === 'switch' || p.kind === 'button') && !p.closed && openSwitches)
      out.push({ from: pin(p, 0), to: pin(p, 1), oneWay: false });
    else if (p.kind === 'slide' && openSwitches) out.push({ from: pin(p, 1), to: pin(p, p.closed ? 0 : 2), oneWay: false });
    else if (CHIPS[p.kind]) {
      const def = CHIPS[p.kind];
      out.push({ from: pin(p, def.vcc - 1), to: pin(p, def.gnd - 1), oneWay: false });
    }
  }
  return out;
}

/** Can current get from any + terminal to 0 V? `directed` respects which way round each LED is. */
function reaches(starts: string[], goal: string, es: Edge[], directed: boolean): boolean {
  const seen = new Set(starts);
  const queue = [...starts];
  while (queue.length) {
    const at = queue.shift()!;
    if (at === goal) return true;
    for (const e of es) {
      const next = e.from === at ? e.to : e.to === at && !(directed && e.oneWay) ? e.from : null;
      if (next !== null && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

export function tariqHint(bench: Bench): TariqHint {
  if (bench.parts.length === 0 && bench.wires.length === 0) return 'empty';
  const plusLeads = bench.leads.filter((l) => (PLUS as readonly string[]).includes(l.terminal));
  if (plusLeads.length === 0 || !bench.leads.some((l) => l.terminal === MINUS)) return 'noLeads';

  const net = zeroOhmNets(bench);
  const plus = [...new Set(plusLeads.map((l) => net(l.terminal)))];
  const minus = net(MINUS);
  if (plus.includes(minus)) return 'short';

  const leds = bench.parts.filter((p) => p.kind === 'led');
  if (leds.some((p) => p.burnt)) return 'ledBurnt';
  const across = (p: Placed) => {
    const [a, k] = [net(stripOf(p.pins[0])), net(stripOf(p.pins[1]))];
    return (plus.includes(a) && k === minus) || (plus.includes(k) && a === minus);
  };
  if (leds.some(across)) return 'noResistor';

  const closedOnly = edges(bench, net, false);
  if (reaches(plus, minus, closedOnly, true)) return bench.psu.on ? 'ok' : 'supplyOff';
  if (reaches(plus, minus, closedOnly, false)) return 'ledBackwards';
  if (reaches(plus, minus, edges(bench, net, true), false)) return 'switchOpen';
  return 'open';
}
