// Nodal analysis for the Electronics bench: conductances and current sources only. Voltage sources (bench supply,
// chip outputs, LEDs when on) are entered as their Norton equivalents, so the matrix stays small and never needs
// extra rows. Gaussian elimination with partial pivoting; a tiny conductance to ground on every node (gmin) keeps a
// floating node solvable, like the leakage in a real circuit.

/** A conductance g (siemens) between nodes a and b. */
export interface Conductance {
  t: 'G';
  a: string;
  b: string;
  g: number;
}
/** A constant current i (amps) that leaves node a and enters node b. */
export interface Current {
  t: 'I';
  a: string;
  b: string;
  i: number;
}
export type Element = Conductance | Current;

const GMIN = 1e-9;

/** Node voltages relative to `ground`. Nodes missing from the result are at 0 V (ground itself). */
export function solve(nodes: readonly string[], ground: string, elements: readonly Element[]): Map<string, number> {
  const index = new Map<string, number>();
  for (const n of nodes) if (n !== ground && !index.has(n)) index.set(n, index.size);
  const size = index.size;
  const A = Array.from({ length: size }, () => new Float64Array(size));
  const z = new Float64Array(size);
  for (let k = 0; k < size; k++) A[k][k] += GMIN;
  const at = (n: string) => (n === ground ? -1 : (index.get(n) ?? -1));

  for (const e of elements) {
    const a = at(e.a);
    const b = at(e.b);
    if (e.t === 'G') {
      if (a >= 0) A[a][a] += e.g;
      if (b >= 0) A[b][b] += e.g;
      if (a >= 0 && b >= 0) {
        A[a][b] -= e.g;
        A[b][a] -= e.g;
      }
    } else {
      if (a >= 0) z[a] -= e.i;
      if (b >= 0) z[b] += e.i;
    }
  }

  for (let col = 0; col < size; col++) {
    let pivot = col;
    for (let r = col + 1; r < size; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [z[col], z[pivot]] = [z[pivot], z[col]];
    const p = A[col][col];
    for (let r = col + 1; r < size; r++) {
      const f = A[r][col] / p;
      if (f === 0) continue;
      for (let c = col; c < size; c++) A[r][c] -= f * A[col][c];
      z[r] -= f * z[col];
    }
  }
  const x = new Float64Array(size);
  for (let r = size - 1; r >= 0; r--) {
    let s = z[r];
    for (let c = r + 1; c < size; c++) s -= A[r][c] * x[c];
    x[r] = s / A[r][r];
  }
  const out = new Map<string, number>([[ground, 0]]);
  for (const [n, k] of index) out.set(n, x[k]);
  return out;
}
