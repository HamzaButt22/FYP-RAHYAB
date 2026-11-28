// From "the student picked this one of several" to the forced-choice pairs the result system reads.
//
// The server's interest scorer (backend/scoring interests.py) counts one thing: a `choice_made` event whose
// data is { pair: "R-S", picked: "R" }, the student choosing one interest type over another. Both full games
// show the student more than two options at once (three roads at a fork, three answers on a card, six
// stalls on the map). Picking one of them says the student preferred it to every other option on screen, so
// one pick becomes one pair per option that was passed over. The pair is always written in the standard
// order R, I, A, S, E, C (the scorer reads either order, but one order keeps the records easy to compare).
// Pure TypeScript: tested with `pnpm test`.

export const RIASEC_ORDER = ['R', 'I', 'A', 'S', 'E', 'C'] as const;
export type RiasecCode = (typeof RIASEC_ORDER)[number];

export function isRiasec(value: unknown): value is RiasecCode {
  return typeof value === 'string' && (RIASEC_ORDER as readonly string[]).includes(value);
}

/** "S" and "R" -> "R-S"; null for the same type twice. */
export function canonicalPair(a: RiasecCode, b: RiasecCode): string | null {
  if (a === b) return null;
  return RIASEC_ORDER.indexOf(a) < RIASEC_ORDER.indexOf(b) ? `${a}-${b}` : `${b}-${a}`;
}

export interface PairChoice {
  pair: string;
  picked: RiasecCode;
}

/**
 * The student picked `picked` when `offered` were on screen (the picked one may be in the list or not).
 * Gives one pair for each different type that was passed over, each type counted once, in the order offered.
 */
export function pairsFromPick(picked: RiasecCode, offered: readonly RiasecCode[]): PairChoice[] {
  const out: PairChoice[] = [];
  const seen = new Set<RiasecCode>([picked]);
  for (const other of offered) {
    if (seen.has(other)) continue;
    seen.add(other);
    const pair = canonicalPair(picked, other);
    if (pair) out.push({ pair, picked });
  }
  return out;
}
