// Parts for the Electronics bench, with real values and pinouts (Skill Labs v3). Pinouts follow the common
// TI/Motorola datasheets for the 74LS family; a teacher should check them before the pilot.

export type Bit = 0 | 1;

export interface GateDef {
  ins: number[];
  out: number;
  fn: (bits: Bit[]) => Bit;
}

export interface ChipDef {
  name: string;
  /** What is printed in the datasheet title, e.g. "Quad 2-input AND gate". */
  title: string;
  pins: 14 | 16;
  vcc: number;
  gnd: number;
  gates: GateDef[];
  /** Supply current drawn by the chip itself, as a resistance between Vcc and GND (about 4 mA at 5 V). */
  quiescentOhms: number;
}

const b = (v: boolean): Bit => (v ? 1 : 0);
const AND = (x: Bit[]) => b(x.every((v) => v === 1));
const OR = (x: Bit[]) => b(x.some((v) => v === 1));
const NAND = (x: Bit[]) => b(!x.every((v) => v === 1));
const NOR = (x: Bit[]) => b(!x.some((v) => v === 1));
const XOR = (x: Bit[]) => b(x.filter((v) => v === 1).length % 2 === 1);
const NOT = (x: Bit[]) => b(x[0] === 0);

/** The usual quad 2-input layout: gates on pins (1,2→3) (4,5→6) (9,10→8) (12,13→11). */
const quad = (fn: GateDef['fn']): GateDef[] => [
  { ins: [1, 2], out: 3, fn },
  { ins: [4, 5], out: 6, fn },
  { ins: [9, 10], out: 8, fn },
  { ins: [12, 13], out: 11, fn },
];

export const CHIPS: Record<string, ChipDef> = {
  '74LS00': { name: '74LS00', title: 'Quad 2-input NAND gate', pins: 14, vcc: 14, gnd: 7, gates: quad(NAND), quiescentOhms: 1200 },
  '74LS02': {
    name: '74LS02',
    title: 'Quad 2-input NOR gate',
    pins: 14,
    vcc: 14,
    gnd: 7,
    // The 7402 is the odd one: outputs on pins 1, 4, 10, 13.
    gates: [
      { ins: [2, 3], out: 1, fn: NOR },
      { ins: [5, 6], out: 4, fn: NOR },
      { ins: [8, 9], out: 10, fn: NOR },
      { ins: [11, 12], out: 13, fn: NOR },
    ],
    quiescentOhms: 1000,
  },
  '74LS04': {
    name: '74LS04',
    title: 'Hex inverter',
    pins: 14,
    vcc: 14,
    gnd: 7,
    gates: [
      { ins: [1], out: 2, fn: NOT },
      { ins: [3], out: 4, fn: NOT },
      { ins: [5], out: 6, fn: NOT },
      { ins: [9], out: 8, fn: NOT },
      { ins: [11], out: 10, fn: NOT },
      { ins: [13], out: 12, fn: NOT },
    ],
    quiescentOhms: 1000,
  },
  '74LS08': { name: '74LS08', title: 'Quad 2-input AND gate', pins: 14, vcc: 14, gnd: 7, gates: quad(AND), quiescentOhms: 1100 },
  '74LS32': { name: '74LS32', title: 'Quad 2-input OR gate', pins: 14, vcc: 14, gnd: 7, gates: quad(OR), quiescentOhms: 900 },
  '74LS86': { name: '74LS86', title: 'Quad 2-input XOR gate', pins: 14, vcc: 14, gnd: 7, gates: quad(XOR), quiescentOhms: 800 },
};

export interface Fault {
  /** 0-based gate index. */
  gate: number;
  stuck: Bit;
}

export function gateOutput(def: ChipDef, gi: number, bits: Bit[], fault?: Fault): Bit {
  if (fault && fault.gate === gi) return fault.stuck;
  return def.gates[gi].fn(bits);
}

/** Pin names as a datasheet prints them: 1A, 1B, 1Y ... GND, VCC. */
export function pinNames(kind: string): string[] {
  const def = CHIPS[kind];
  const names = Array.from({ length: def.pins }, () => 'NC');
  names[def.vcc - 1] = 'VCC';
  names[def.gnd - 1] = 'GND';
  def.gates.forEach((g, i) => {
    g.ins.forEach((pin, k) => (names[pin - 1] = `${i + 1}${'AB'[k]}`));
    names[g.out - 1] = `${i + 1}Y`;
  });
  return names;
}

/** What an IC tester does: every gate through every input pattern. failedGates are 1-based, as printed. */
export function testChip(kind: string, fault?: Fault): { pass: boolean; failedGates: number[] } {
  const def = CHIPS[kind];
  const failed: number[] = [];
  def.gates.forEach((g, gi) => {
    for (let n = 0; n < 1 << g.ins.length; n++) {
      const bits = g.ins.map((_, k) => ((n >> k) & 1) as Bit);
      if (gateOutput(def, gi, bits, fault) !== g.fn(bits)) {
        failed.push(gi + 1);
        return;
      }
    }
  });
  return { pass: failed.length === 0, failedGates: failed };
}

export type LedColour = 'red' | 'yellow' | 'green' | 'blue';
/** Typical forward voltage at about 10 mA. */
export const LED_VF: Record<LedColour, number> = { red: 1.8, yellow: 2.0, green: 2.1, blue: 3.0 };
/** Above this an LED is destroyed (typical absolute maximum is 20-30 mA continuous). */
export const LED_MAX_AMPS = 0.03;
export const LED_FULL_AMPS = 0.02;

/** TTL levels (74LS, datasheet typical): input LOW up to 0.8 V, HIGH from 2.0 V; output HIGH about 3.4 V. */
export const TTL = { vil: 0.8, vih: 2.0, voh: 3.4, rOutHigh: 100, vol: 0.25, rOutLow: 15, rInput: 12_000, vccMin: 4.5, vccMax: 7 } as const;
