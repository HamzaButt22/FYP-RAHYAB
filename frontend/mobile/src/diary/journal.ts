// The student's own week journal on this phone (S-09 Sunday diary, S-21 the letter, FR-94).
//
// While a step plays, every scored forced choice (`choice_made { pair, picked }`, practice excluded) is also
// written here, per student, in the encrypted local database. The diary reads it to recap the week and to
// call back to an earlier choice; the letter reads it to decide how much of itself is readable.
//
// How readable the letter is follows the interest model's certainty, as scoring.json `letter_reveal` says:
//
//     share of words readable = clamp((1 - mean interest SE) / (1 - 0.35), 0, 1)
//
// The SE comes from the same interim scorer the server uses (backend/scoring interests.py, M1 provisional:
// win counts on the probit scale, delta-method SE), ported here so the letter works offline and matches the
// server for the same choices. With no choices the SE is about 1.25, so the letter starts unreadable; more
// choices lower it, and a run of surprising choices can raise it again, so the letter can blur (TC-GAME-09).
// Pure TypeScript: tested with `pnpm test`.

import { RIASEC_ORDER, canonicalPair, isRiasec, type RiasecCode } from '../game/picks.ts';

export interface JournalChoice {
  week: number;
  /** The module that asked (valley-explorer, apna-mela, naya-shehar, ink-story). */
  module: string;
  /** Canonical pair, e.g. "R-S". */
  pair: string;
  picked: RiasecCode;
}

export interface Journal {
  v: 1;
  choices: JournalChoice[];
}

/** Far more than four weeks of all three games give; a cap keeps the record small if something loops. */
export const MAX_CHOICES = 3000;

/** scoring.json letter_reveal: fully readable at this mean SE (the High-confidence rule). */
export const LETTER_FULL_AT_SE = 0.35;

export function emptyJournal(): Journal {
  return { v: 1, choices: [] };
}

/** A saved journal of any shape becomes a valid one (bad entries dropped, never guessed). */
export function readJournal(raw: unknown): Journal {
  const out = emptyJournal();
  const list = (raw as { choices?: unknown } | null)?.choices;
  if (!Array.isArray(list)) return out;
  for (const c of list) {
    const choice = cleanChoice(c);
    if (choice) out.choices.push(choice);
  }
  out.choices = out.choices.slice(-MAX_CHOICES);
  return out;
}

function cleanChoice(c: unknown): JournalChoice | null {
  if (!c || typeof c !== 'object') return null;
  const { week, module, pair, picked } = c as Record<string, unknown>;
  if (typeof week !== 'number' || !Number.isInteger(week) || week < 0 || week > 4) return null;
  if (typeof module !== 'string' || typeof pair !== 'string' || !isRiasec(picked)) return null;
  const parts = pair.split('-');
  if (parts.length !== 2 || !isRiasec(parts[0]) || !isRiasec(parts[1])) return null;
  const canonical = canonicalPair(parts[0], parts[1]);
  if (!canonical || !canonical.split('-').includes(picked)) return null;
  return { week, module, pair: canonical, picked };
}

/** The parts of an event envelope (run.ts Envelope) the journal reads. */
export interface EventLike {
  event_type: string;
  week: number;
  practice: boolean;
  story_version: string;
  data?: { [key: string]: unknown };
}

/** A scored forced choice from an event, or null for anything else (practice choices never count, FR-14). */
export function choiceFromEvent(e: EventLike): JournalChoice | null {
  if (e.event_type !== 'choice_made' || e.practice) return null;
  const module = e.story_version.split('@')[0] ?? '';
  return cleanChoice({ week: e.week, module, pair: e.data?.pair, picked: e.data?.picked });
}

export function addChoice(j: Journal, c: JournalChoice): Journal {
  const choices = [...j.choices, c];
  return { v: 1, choices: choices.length > MAX_CHOICES ? choices.slice(-MAX_CHOICES) : choices };
}

// ---- the interim interest scorer (a port of backend/scoring interests.py) ----

export interface InterestScores {
  theta: Record<RiasecCode, number>;
  se: Record<RiasecCode, number>;
  wins: Record<RiasecCode, number>;
  comparisons: Record<RiasecCode, number>;
  meanSe: number;
  choices: number;
  /** 0..1, share of the pair coverage target reached (pairs.json each_pair_min = 2 for each of 15 pairs). */
  coverage: number;
  /** Pairs answered more than once, and how often the later answers match the pair's most common one. */
  repeatedPairs: number;
  agreement: number | null;
}

const EACH_PAIR_MIN = 2;
const MIN_REPEATED_PAIRS = 8; // scoring.json confidence.interim_rules.min_repeated_pairs

/** The standard normal CDF, accurate to about 1e-15 (erf by its positive series below |z| = 3, else a
 * continued fraction for erfc): the provisional result (results/scorer.ts) must rank like Python's math.erf. */
export function phi(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  let erf: number;
  if (z < 3) {
    // erf(z) = 2/sqrt(pi) e^(-z^2) sum 2^n z^(2n+1) / (1*3*...*(2n+1)): every term positive, no cancellation
    let term = z;
    let sum = z;
    for (let n = 1; term > sum * 1e-17; n++) {
      term *= (2 * z * z) / (2 * n + 1);
      sum += term;
    }
    erf = ((2 / Math.sqrt(Math.PI)) * Math.exp(-z * z)) * sum;
  } else {
    let f = z; // erfc(z) = e^(-z^2)/sqrt(pi) / (z + (1/2)/(z + 1/(z + (3/2)/(z + ...)))), from the tail back
    for (let k = 60; k >= 1; k--) f = z + k / 2 / f;
    erf = 1 - Math.exp(-z * z) / Math.sqrt(Math.PI) / f;
  }
  return x < 0 ? 0.5 * (1 - erf) : 0.5 * (1 + erf);
}

/** The standard normal inverse CDF: Acklam's algorithm, then one Halley step on phi() for full precision
 * (Python's NormalDist.inv_cdf, which the server scorer uses). */
export function probit(p: number): number {
  const x = acklam(p);
  if (!Number.isFinite(x)) return x;
  const u = (phi(x) - p) * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}

function acklam(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - low) return -acklam(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

const pdf = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

function perType(value: number): Record<RiasecCode, number> {
  return { R: value, I: value, A: value, S: value, E: value, C: value };
}

/** `choices` hold canonical pairs ("R-S"), as the journal keeps them. */
export function scoreInterests(choices: readonly Pick<JournalChoice, 'pair' | 'picked'>[]): InterestScores {
  const wins = perType(0);
  const comparisons = perType(0);
  const perPair = new Map<string, Map<RiasecCode, number>>();
  for (const c of choices) {
    const [a, b] = c.pair.split('-') as [RiasecCode, RiasecCode];
    comparisons[a] += 1;
    comparisons[b] += 1;
    wins[c.picked] += 1;
    const picks = perPair.get(c.pair) ?? new Map<RiasecCode, number>();
    picks.set(c.picked, (picks.get(c.picked) ?? 0) + 1);
    perPair.set(c.pair, picks);
  }
  const counts = [...perPair.values()].map((m) => [...m.values()]);
  const total = (n: number[]) => n.reduce((x, y) => x + y, 0);
  const coverage = counts.reduce((sum, n) => sum + Math.min(total(n), EACH_PAIR_MIN), 0) / (EACH_PAIR_MIN * 15);
  const repeated = counts.filter((n) => total(n) >= 2);
  const agreement =
    repeated.length >= MIN_REPEATED_PAIRS
      ? repeated.reduce((sum, n) => sum + Math.max(...n) - 1, 0) / repeated.reduce((sum, n) => sum + total(n) - 1, 0)
      : null;
  const theta = perType(0);
  const se = perType(0);
  for (const t of RIASEC_ORDER) {
    const p = (wins[t] + 0.5) / (comparisons[t] + 1);
    theta[t] = probit(p);
    se[t] = Math.sqrt((p * (1 - p)) / (comparisons[t] + 1)) / pdf(theta[t]);
  }
  const meanSe = RIASEC_ORDER.reduce((sum, t) => sum + se[t], 0) / RIASEC_ORDER.length;
  return { theta, se, wins, comparisons, meanSe, choices: choices.length, coverage, repeatedPairs: repeated.length, agreement };
}

/** scoring.json letter_reveal: 0 (unreadable) to 1 (fully readable). */
export function letterShare(meanSe: number): number {
  return Math.min(1, Math.max(0, (1 - meanSe) / (1 - LETTER_FULL_AT_SE)));
}

export type Meaning = 'none' | 'low' | 'mid' | 'high' | 'full';

/** Which plain line explains the letter's readability (S-21: "one plain line on what that means"). */
export function meaningOf(share: number): Meaning {
  if (share <= 0) return 'none';
  if (share < 0.34) return 'low';
  if (share < 0.8) return 'mid';
  if (share < 1) return 'high';
  return 'full';
}

/** Types by score, highest first; ties keep the R-I-A-S-E-C order. Types never offered are left out. */
export function topTypes(scores: InterestScores, k = 3): RiasecCode[] {
  return RIASEC_ORDER.filter((t) => scores.comparisons[t] > 0)
    .map((t, i) => ({ t, i, v: scores.theta[t] }))
    .sort((x, y) => y.v - x.v || x.i - y.i)
    .slice(0, k)
    .map((x) => x.t);
}

export function upToWeek(choices: readonly JournalChoice[], week: number): JournalChoice[] {
  return choices.filter((c) => c.week <= week);
}

// ---- the Sunday diary (S-09) ----

export type Trend = 'first' | 'sharper' | 'blurrier' | 'same';

export interface Callback {
  /** The earlier week the remembered choice is from. */
  week: number;
  picked: RiasecCode;
  over: RiasecCode;
  /** 'again': the same pair came up this week with the same pick; 'changed': the other way; 'earlier': just a memory. */
  kind: 'again' | 'changed' | 'earlier';
}

export interface WeekDiary {
  week: number;
  /** Scored choices made this week. */
  choices: number;
  /** The type picked most often this week, when the week has enough choices to say so (and one clear leader). */
  leaning: RiasecCode | null;
  /** Readable share of the letter before and after this week. */
  before: number;
  after: number;
  trend: Trend;
  callback: Callback | null;
  /** The letter's current top three, for its wording. */
  top: RiasecCode[];
}

/** A week needs this many choices before the diary says which way it leaned. */
export const MIN_CHOICES_FOR_LEANING = 4;
/** A change in readability smaller than this (2 percentage points) is shown as "about the same". */
export const SAME_WITHIN = 0.02;

function leaningOf(choices: readonly JournalChoice[]): RiasecCode | null {
  if (choices.length < MIN_CHOICES_FOR_LEANING) return null;
  const count = perType(0);
  for (const c of choices) count[c.picked] += 1;
  const ranked = [...RIASEC_ORDER].sort((a, b) => count[b] - count[a]);
  return count[ranked[0]] > count[ranked[1]] ? ranked[0] : null;
}

function otherOf(c: JournalChoice): RiasecCode {
  const [a, b] = c.pair.split('-') as [RiasecCode, RiasecCode];
  return c.picked === a ? b : a;
}

/**
 * One earlier choice to remember: preferably a pair that came up again this week (did they pick the same
 * way?), else the latest choice from an earlier scored week. Deterministic, so the diary reads the same each
 * time it is opened.
 */
export function callbackFor(all: readonly JournalChoice[], week: number): Callback | null {
  const thisWeek = all.filter((c) => c.week === week);
  const earlier = all.filter((c) => c.week >= 1 && c.week < week);
  if (earlier.length === 0) return null;
  for (let i = earlier.length - 1; i >= 0; i--) {
    const old = earlier[i];
    const now = thisWeek.find((c) => c.pair === old.pair);
    if (now) return { week: old.week, picked: old.picked, over: otherOf(old), kind: now.picked === old.picked ? 'again' : 'changed' };
  }
  const old = earlier[earlier.length - 1];
  return { week: old.week, picked: old.picked, over: otherOf(old), kind: 'earlier' };
}

/** Which way the letter moved this week. It can blur (FR-94): the diary then says so plainly. */
export function trendOf(before: number, after: number, first: boolean): Trend {
  if (first) return 'first';
  if (after - before > SAME_WITHIN) return 'sharper';
  if (before - after > SAME_WITHIN) return 'blurrier';
  return 'same';
}

export function weekDiary(j: Journal, week: number): WeekDiary {
  const beforeScores = scoreInterests(upToWeek(j.choices, week - 1));
  const afterScores = scoreInterests(upToWeek(j.choices, week));
  const before = letterShare(beforeScores.meanSe);
  const after = letterShare(afterScores.meanSe);
  const thisWeek = j.choices.filter((c) => c.week === week);
  const trend = trendOf(before, after, week <= 1 && beforeScores.choices === 0);
  return {
    week,
    choices: thisWeek.length,
    leaning: leaningOf(thisWeek),
    before,
    after,
    trend,
    callback: callbackFor(j.choices, week),
    top: topTypes(afterScores),
  };
}

// ---- the letter's words (S-21) ----

export interface LetterWord {
  text: string;
  readable: boolean;
}

/** A small stable hash (FNV-1a), so each word has a fixed place in the reveal order. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * Splits the letter's smudgeable lines into words and marks the first `share` of them (in a fixed,
 * scattered order) as readable. The order depends only on each word's place, so a larger share always shows
 * every word a smaller share showed (the ink settles; it never jumps around).
 */
export function revealWords(lines: readonly string[], share: number): LetterWord[][] {
  const words = lines.map((line) => line.split(/\s+/).filter(Boolean));
  const flat: { line: number; index: number; rank: number }[] = [];
  words.forEach((ws, line) => ws.forEach((_, index) => flat.push({ line, index, rank: hash(`${line}:${index}`) })));
  flat.sort((a, b) => a.rank - b.rank || a.line - b.line || a.index - b.index);
  const clamped = Math.min(1, Math.max(0, share));
  const shown = clamped >= 1 ? flat.length : Math.floor(clamped * flat.length);
  const open = new Set(flat.slice(0, shown).map((w) => `${w.line}:${w.index}`));
  return words.map((ws, line) => ws.map((text, index) => ({ text, readable: open.has(`${line}:${index}`) })));
}

/** Whole percent for the screen, never rounding a partly readable letter up to 100 or a started one down to 0. */
export function percent(share: number): number {
  if (share <= 0) return 0;
  if (share >= 1) return 100;
  return Math.min(99, Math.max(1, Math.round(share * 100)));
}
