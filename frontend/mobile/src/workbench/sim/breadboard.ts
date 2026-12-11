// A standard 830-point solderless breadboard (Electronics bench, Skill Labs v3).
// 63 columns. Rows a-e of a column are joined (one metal strip), and so are f-j; the centre channel splits them,
// so a DIP chip can straddle it. Four power rails (top +/-, bottom +/-) run the whole length, with 50 holes each
// in ten groups of five. Hole ids: 'e12' (row e, column 12) and 'T+12', 'T-12', 'B+12', 'B-12' for the rails.

export const COLS = 63;
export const ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;
export type Rail = 'T+' | 'T-' | 'B+' | 'B-';
export const RAILS: Rail[] = ['T-', 'T+', 'B-', 'B+'];

/** Rail holes sit in columns 3-61, in groups of five with a gap after each group. */
export const isRailCol = (c: number) => c >= 3 && c <= 61 && (c - 3) % 6 !== 5;

const MAIN = /^([a-j])([1-9]|[1-5]\d|6[0-3])$/;
const RAIL = /^([TB][+-])([1-9]|[1-5]\d|6[0-3])$/;

export function isHole(h: string): boolean {
  const m = MAIN.exec(h);
  if (m) return true;
  const r = RAIL.exec(h);
  return !!r && isRailCol(Number(r[2]));
}

/** The metal strip a hole belongs to: every hole of one strip is the same electrical node. */
export function stripOf(h: string): string {
  const m = MAIN.exec(h);
  if (m) return `${m[2]}${m[1] <= 'e' ? 'ae' : 'fj'}`;
  const r = RAIL.exec(h);
  if (r && isRailCol(Number(r[2]))) return r[1];
  throw new Error(`not a breadboard hole: ${h}`);
}

export const HOLES: string[] = [
  ...RAILS.flatMap((r) => Array.from({ length: COLS }, (_, i) => `${r}${i + 1}`).filter(isHole)),
  ...ROWS.flatMap((r) => Array.from({ length: COLS }, (_, i) => `${r}${i + 1}`)),
];

/** Position in hole pitches (0.1 inch): x = column; rails above and below, a 3-pitch channel in the middle. */
const ROW_Y: Record<string, number> = {
  'T-': 0, 'T+': 1, a: 3, b: 4, c: 5, d: 6, e: 7, f: 10, g: 11, h: 12, i: 13, j: 14, 'B-': 16, 'B+': 17,
};
export const BOARD_H = 18;

export function holeXY(h: string): { x: number; y: number } {
  const m = MAIN.exec(h);
  if (m) return { x: Number(m[2]), y: ROW_Y[m[1]] };
  const r = RAIL.exec(h);
  if (r) return { x: Number(r[2]), y: ROW_Y[r[1]] };
  throw new Error(`not a breadboard hole: ${h}`);
}

/** The hole nearest to a point (in pitches), or null when the point is off the board. */
export function nearestHole(x: number, y: number): string | null {
  const c = Math.round(x);
  if (c < 1 || c > COLS) return null;
  let best: string | null = null;
  let dist = 0.6;
  for (const [row, ry] of Object.entries(ROW_Y)) {
    const d = Math.abs(ry - y);
    if (d >= dist) continue;
    const id = `${row}${c}`;
    if (isHole(id)) {
      best = id;
      dist = d;
    }
  }
  return best;
}
