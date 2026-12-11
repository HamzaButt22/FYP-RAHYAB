// Lab maths shared by every practical (Skill Labs v2): best-fit line, % difference, rounding and repeatable
// measurement noise. Pure, so the node tests can run it.

export interface Point {
  x: number;
  y: number;
}

/** Least-squares straight line through the points; null when every x is the same. */
export function fitLine(points: readonly Point[]): { slope: number; intercept: number } | null {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

/** How far a measured value is from the accepted one, in % of the accepted value. */
export function percentDiff(measured: number, accepted: number): number {
  if (accepted === 0) return measured === 0 ? 0 : Infinity;
  return (Math.abs(measured - accepted) / Math.abs(accepted)) * 100;
}

/** Rounds to a meter's resolution, e.g. 0.01 V. */
export function roundTo(x: number, step: number): number {
  const places = Math.max(0, Math.ceil(-Math.log10(step)));
  return Number((Math.round(x / step) * step).toFixed(places));
}

/** A value with n significant figures, never in e-notation. */
export function sig(x: number, n: number): string {
  const s = x.toPrecision(n);
  return s.includes('e') ? String(Number(s)) : s;
}

/** Repeatable noise in [-1, 1]: the same student sees the same readings each visit (FNV-1a + mulberry32). */
export function jitter(seed: string, i: number): number {
  let h = 0x811c9dc5;
  for (const ch of `${seed}#${i}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  let t = (h + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return u * 2 - 1;
}
