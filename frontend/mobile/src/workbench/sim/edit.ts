// Placing parts and wires on the breadboard (Electronics bench, Skill Labs v3): where each part's legs go, and
// what a real board would not allow (a hole holds one lead; a chip must straddle the centre channel).
import { HOLES, holeXY, isHole } from './breadboard.ts';
import { CHIPS } from './parts.ts';
import type { Bench } from './simulate.ts';

export type PlaceError = 'offBoard' | 'taken' | 'straddle' | 'tooFar' | 'same';

/** How far, in holes, the two legs of a resistor or LED can be bent apart. */
export const MAX_REACH = 10;

const BY_XY = new Map(HOLES.map((h) => [`${holeXY(h).x},${holeXY(h).y}`, h]));
const holeAtXY = (x: number, y: number) => BY_XY.get(`${x},${y}`) ?? null;
const MAIN = /^([a-j])(\d+)$/;

/** How many taps a part needs to go on the board: a chip and a slide switch one, a two-legged part two. */
export const tapsFor = (kind: string) => (CHIPS[kind] || kind === 'slide' ? 1 : 2);

/** The holes a part's pins go in, from the hole(s) the student tapped; null if it cannot sit there. */
export function footprint(kind: string, taps: string[]): string[] | null {
  if (!taps.every(isHole)) return null;
  const chip = CHIPS[kind];
  if (chip) {
    // Notch on the left: pin 1 bottom left in row f, counting anticlockwise, so the last pin is above pin 1.
    const m = MAIN.exec(taps[0]);
    const half = chip.pins / 2;
    if (!m || m[1] !== 'f') return null;
    const c = Number(m[2]);
    if (c + half - 1 > 63) return null;
    return Array.from({ length: chip.pins }, (_, i) => (i < half ? `f${c + i}` : `e${c + chip.pins - 1 - i}`));
  }
  if (kind === 'slide') {
    const m = MAIN.exec(taps[0]);
    if (!m || Number(m[2]) + 2 > 63) return null;
    return [0, 1, 2].map((d) => `${m[1]}${Number(m[2]) + d}`);
  }
  const [a, b] = taps;
  if (!a || !b || a === b) return null;
  const [p, q] = [holeXY(a), holeXY(b)];
  return Math.hypot(p.x - q.x, p.y - q.y) <= MAX_REACH ? [a, b] : null;
}

/** Why a part's pins cannot go in these holes, or null when they can. */
export function placeProblem(bench: Bench, holes: string[], ignorePart?: string): PlaceError | null {
  if (!holes.every(isHole)) return 'offBoard';
  const used = usedHoles(bench, ignorePart);
  return holes.some((h) => used.has(h)) ? 'taken' : null;
}

export function wireProblem(bench: Bench, a: string, b: string): PlaceError | null {
  if (a === b) return 'same';
  return placeProblem(bench, [a, b]);
}

function usedHoles(bench: Bench, ignorePart?: string): Set<string> {
  const used = new Set<string>();
  for (const p of bench.parts) if (p.id !== ignorePart) p.pins.forEach((h) => used.add(h));
  for (const w of bench.wires) used.add(w.a).add(w.b);
  return used;
}

export type Item = { type: 'part'; id: string } | { type: 'wire'; index: number };

/** What has a lead in this hole. */
export function itemAt(bench: Bench, hole: string): Item | null {
  const p = bench.parts.find((x) => x.pins.includes(hole));
  if (p) return { type: 'part', id: p.id };
  const index = bench.wires.findIndex((w) => w.a === hole || w.b === hole);
  return index >= 0 ? { type: 'wire', index } : null;
}

/** Slide a placed part by whole holes, keeping its shape. */
export function moveProblem(bench: Bench, id: string, dx: number, dy: number): { pins: string[] } | { error: PlaceError } {
  const p = bench.parts.find((x) => x.id === id);
  if (!p) return { error: 'offBoard' };
  const pins = p.pins.map((h) => {
    const { x, y } = holeXY(h);
    return holeAtXY(x + dx, y + dy);
  });
  if (pins.some((h) => h === null)) return { error: 'offBoard' };
  const moved = pins as string[];
  if (CHIPS[p.kind] && footprint(p.kind, [moved[0]])?.join() !== moved.join()) return { error: 'straddle' };
  const problem = placeProblem(bench, moved, id);
  return problem ? { error: problem } : { pins: moved };
}
