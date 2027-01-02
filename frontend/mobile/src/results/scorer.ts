// The provisional on-device result (FR-49): a TypeScript copy of backend/scoring (abilities.py, congruence.py,
// rules.py and recommend.py), so the phone can rank paths when there is no internet. It reads the bundled
// streams.json and scoring.json (passed in), so it gives the same top 3, bands, reasons, doors and Plan B as the server
// for the same inputs; stages.ts then decides what each class is shown (scorer.test.ts checks 200 golden profiles written by the Python scorer, TC-SCORE-02).
// Left out on purpose, as the server result replaces this one after sync: the group fit check (fitcheck.py,
// FR-99), the input hash and "Why this?". Change the Python first, then this file, then re-run
// `uv run python tools/golden_profiles.py` in backend/scoring.

import { RIASEC_ORDER, type RiasecCode } from '../game/picks.ts';
import { phi, scoreInterests, type InterestScores } from '../diary/journal.ts';

type Profile = Record<RiasecCode, number>;
export interface Path {
  id: string;
  riasec: Profile;
  abilities?: string[];
  subjects?: unknown[];
  boards?: string[];
  situations?: string[];
  requires?: string[];
  opens?: string[];
}
interface Gate {
  id: string;
  verification: string;
  source_url?: string;
}
interface DoorSpec {
  to: string;
  state: DoorState;
  gates: string[];
  route?: string;
  needs_biology?: boolean;
}
export interface StreamsData {
  version: string;
  by_class: Record<string, { paths: Path[] }>;
  gates: Gate[];
  routes?: { items: { id: string; by_board?: Record<string, { verification: string }> }[] };
  doors?: { destinations?: Record<string, { label_key?: string }>; by_path?: Record<string, DoorSpec[]> };
}
export interface ScoringData {
  version: string;
  m3_recommender: {
    fit_bands: { strong: number; good: number };
    congruence: { min_differentiation: { value: number }; marks_subjects?: Record<string, unknown[]> };
  };
}

// ---- abilities.py: interim Rasch EAP per task family ----

const FAMILY_NAMES: Record<string, string> = {
  PLN: 'planning',
  LOG: 'logic',
  NUM: 'numerical',
  SPA: 'spatial',
  ABS: 'abstract',
  VRB: 'verbal',
};
const LEVEL_DIFFICULTY: Record<number, number> = { 1: -1.5, 2: -0.5, 3: 0.5, 4: 1.5 };
const MIN_ITEMS = 4;
const GRID = Array.from({ length: 161 }, (_, i) => (i - 80) / 20);

export interface Answer {
  item_id: string;
  family: string;
  correct: boolean;
  difficulty: number;
  attempt: number;
  skipped: boolean;
}

/** Python's round(x, n) for the values the scorer stores (half away from zero; exact ties do not occur). */
const round = (x: number, n = 4) => Number(x.toFixed(n)) + 0;

function nominalDifficulty(level: unknown, valley: unknown): number {
  if (typeof level === 'number' && Number.isInteger(level) && level in LEVEL_DIFFICULTY) return LEVEL_DIFFICULTY[level];
  if (typeof valley !== 'number' || valley < 1 || valley > 6) return 0;
  return round((valley - 3.5) * 0.6);
}

/** One `task_result` as the ability scorer reads it (results.py _puzzle_answer): Naya Shehar sends one result
 * per puzzle (with `level`), Valley Explorer one per try (`attempt`), its difficulty in task_item_presented. */
export function puzzleAnswer(itemId: string, data: Record<string, unknown>, shownDifficulty: unknown): Answer {
  const onePerPuzzle = 'solved' in data || 'level' in data;
  const attempt = data.attempt;
  return {
    item_id: itemId,
    family: String(data.family),
    correct: data.correct === true,
    difficulty: nominalDifficulty(data.level, shownDifficulty),
    attempt: onePerPuzzle ? 1 : typeof attempt === 'number' && Number.isInteger(attempt) ? attempt : 1,
    skipped: data.skipped === true,
  };
}

function eap(answers: { b: number; correct: boolean }[]): [number, number] {
  const logPost = GRID.map((t) => {
    let ll = -0.5 * t * t;
    for (const { b, correct } of answers) {
      const p = 1 / (1 + Math.exp(-(t - b)));
      ll += Math.log(correct ? p : 1 - p);
    }
    return ll;
  });
  const top = Math.max(...logPost);
  const w = logPost.map((v) => Math.exp(v - top));
  const total = w.reduce((s, x) => s + x, 0);
  const mean = w.reduce((s, x, i) => s + x * GRID[i], 0) / total;
  const variance = w.reduce((s, x, i) => s + x * GRID[i] * GRID[i], 0) / total - mean * mean;
  return [mean, Math.sqrt(Math.max(0, variance))];
}

/** First attempts per family -> theta by streams.json family name; families with too few items are left out. */
export function scoreAbilities(answers: readonly Answer[]): Record<string, number> {
  const first = new Map<string, Answer>();
  for (const a of answers) {
    if (!(a.family in FAMILY_NAMES) || a.attempt !== 1 || first.has(a.item_id)) continue;
    first.set(a.item_id, a);
  }
  const byFamily = new Map<string, Answer[]>();
  for (const a of first.values()) if (!a.skipped) byFamily.set(a.family, [...(byFamily.get(a.family) ?? []), a]);
  const out: Record<string, number> = {};
  for (const code of [...byFamily.keys()].sort()) {
    const rs = byFamily.get(code) ?? [];
    if (rs.length < MIN_ITEMS) continue;
    out[FAMILY_NAMES[code]] = round(eap(rs.map((r) => ({ b: r.difficulty, correct: r.correct })))[0]);
  }
  return out;
}

// ---- congruence.py ----

const WEIGHTS = { interest: 0.55, ability: 0.35, marks: 0.1 } as const;
type Term = keyof typeof WEIGHTS;

const MIN_SD = 1e-6; // congruence.py: a flatter profile has no shape (AUDIT-1-007)

function pearson(a: number[], b: number[]): number | null {
  if (![...a, ...b].every(Number.isFinite)) return null;
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  const da = a.map((x) => x - ma);
  const db = b.map((y) => y - mb);
  const sa = Math.sqrt(da.reduce((s, x) => s + x * x, 0));
  const sb = Math.sqrt(db.reduce((s, y) => s + y * y, 0));
  if (sa / Math.sqrt(a.length) < MIN_SD || sb / Math.sqrt(b.length) < MIN_SD) return null;
  return da.reduce((s, x, i) => s + x * db[i], 0) / (sa * sb);
}

const studentProfile = (theta: Profile) => RIASEC_ORDER.map((t) => phi(theta[t]));
const differentiation = (theta: Profile) => {
  const p = studentProfile(theta);
  return Math.max(...p) - Math.min(...p);
};

function marksSupport(marks: Record<string, number> | null, subjects: string[]): number | null {
  if (!marks || Object.keys(marks).length === 0) return null;
  const vals = subjects.filter((s) => s in marks && marks[s] >= 0 && marks[s] <= 100).map((s) => marks[s] / 100);
  return vals.length ? vals.reduce((s, x) => s + x, 0) / vals.length : null;
}

interface Fit {
  id: string;
  fit: number;
  contributions: Partial<Record<Term, number>>;
}

function pathFit(
  path: Path,
  theta: Profile,
  ability: Record<string, number>,
  marks: Record<string, number> | null,
  subjects: string[],
  minDiff: number
): Fit {
  const terms: Partial<Record<Term, number>> = {};
  if (differentiation(theta) >= minDiff) {
    const r = pearson(studentProfile(theta), RIASEC_ORDER.map((t) => path.riasec[t]));
    if (r !== null) terms.interest = (r + 1) / 2;
  }
  const measured = (path.abilities ?? []).flatMap((f) => (f in ability && Number.isFinite(ability[f]) ? [phi(ability[f])] : []));
  if (measured.length) terms.ability = measured.reduce((s, x) => s + x, 0) / measured.length;
  const m = marksSupport(marks, subjects);
  if (m !== null) terms.marks = m;
  const keys = Object.keys(terms) as Term[];
  if (!keys.length) return { id: path.id, fit: 0, contributions: {} };
  const totalW = keys.reduce((s, k) => s + WEIGHTS[k], 0);
  const contributions: Partial<Record<Term, number>> = {};
  for (const k of keys) contributions[k] = (WEIGHTS[k] / totalW) * (terms[k] ?? 0);
  return { id: path.id, fit: keys.reduce((s, k) => s + (contributions[k] ?? 0), 0), contributions };
}

/** Highest fit first; ties broken by path id (Python sorts on round(fit, 12)). */
const byFit = (a: Fit, b: Fit) => round(b.fit, 12) - round(a.fit, 12) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// ---- rules.py: doors ----

type DoorState = 'open' | 'extra_step' | 'closed';
export interface DoorJson {
  to: string;
  label_key: string;
  state: DoorState;
  gates: string[];
  verification: string;
  sources: string[];
  check_with_board: boolean;
  route?: string;
  note?: string;
}

const BIOLOGY = new Set(['matric_science_bio', 'science_biology', 'biology', 'pre_medical', 'science']);
const NO_BIOLOGY = new Set([
  'matric_science_cs',
  'matric_humanities',
  'matric_tech_fashion',
  'matric_tech_computer',
  'matric_tech_trade',
  'science_computer',
  'computer',
  'arts',
  'humanities',
  'general',
]);
const VERIFICATION_ORDER: Record<string, number> = { unverified: 0, reported: 1, primary: 2 };

function hasBiology(group: string | null): boolean | null {
  if (!group) return null;
  const g = group.trim().toLowerCase();
  return BIOLOGY.has(g) ? true : NO_BIOLOGY.has(g) ? false : null;
}

function doorsFor(pathId: string, data: StreamsData, group: string | null): DoorJson[] {
  const gates = new Map(data.gates.map((g) => [g.id, g]));
  const destinations = data.doors?.destinations ?? {};
  const out: DoorJson[] = [];
  for (const d of data.doors?.by_path?.[pathId] ?? []) {
    const used = d.gates.flatMap((id) => gates.get(id) ?? []);
    if (!used.length) continue;
    const weakest = used.reduce((w, g) =>
      (VERIFICATION_ORDER[g.verification] ?? 0) < (VERIFICATION_ORDER[w.verification] ?? 0) ? g : w
    ).verification;
    let state = d.state;
    let check = false;
    let route = d.route;
    let note: string | undefined;
    if (used.every((g) => g.verification === 'unverified')) [state, check] = ['extra_step', true];
    if (d.needs_biology && state === 'open') {
      const bio = hasBiology(group);
      if (bio === false) [state, route, note] = ['extra_step', 'switch_group_window', 'needs_biology_at_matric'];
      else if (bio === null) note = 'needs_biology_at_matric';
    }
    out.push({
      to: d.to,
      label_key: destinations[d.to]?.label_key ?? `door.${d.to}`,
      state,
      gates: used.map((g) => g.id),
      verification: weakest,
      sources: used.flatMap((g) => (g.source_url ? [g.source_url] : [])),
      check_with_board: check,
      ...(route ? { route } : {}),
      ...(note ? { note } : {}),
    });
  }
  return out;
}

// ---- recommend.py ----

const SUPPORTED: Record<number, string> = { 8: '8', 9: '9-10', 10: '9-10', 11: '11-12', 12: '11-12' };
const MODE_FOR: Record<string, string> = { '8': 'matric', '9-10': 'inter', '11-12': 'university' };
const RANK_MIN_DIFFERENTIATION = 0.5;
const RANK_MIN_AGREEMENT = 0.6;
const MEDIUM_MIN_DIFFERENTIATION = 0.55;
const MEDIUM_MIN_AGREEMENT = 0.7;
type Band = 'worth_a_look' | 'good' | 'strong';
const WEEKS_FOR_RESULTS = 4;
const ABILITY_REASON_MIN = 0.5;
const GOOD_MARKS = 0.6;

export class InsufficientEvidence extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}
export class NotSupported extends Error {}

export interface Context {
  grade: number;
  board: string | null;
  current_group: string | null;
  weeks_played: number;
  marks: Record<string, number> | null;
  situation: string | null;
}

export interface Reason {
  code: string;
  types?: RiasecCode[];
  families?: string[];
  doors?: string[];
}
export interface Card {
  stream_id: string;
  fit: number;
  fit_band: Band;
  reasons: Reason[];
  doors: DoorJson[];
  plan_b: string[];
}
/** rules.py for_o_level_student: bundles only for O Level students; never an O-Level-only path for Matric. */
function forOLevelStudent(p: Path, oLevel: boolean): boolean {
  const bundle = (p.situations ?? []).includes('o_a_level');
  if (oLevel) return bundle;
  return !bundle && !(p.requires ?? []).some((r) => String(r).startsWith('O Level'));
}

export interface LocalResult {
  mode: string;
  confidence: 'medium' | 'low';
  ranked: Card[];
}

function evidenceProblem(s: InterestScores, diff: number): string | null {
  if (s.coverage < 0.8) return 'low_coverage';
  if (RIASEC_ORDER.filter((t) => s.se[t] > 0.6).length >= 3) return 'uncertain_interests';
  if (s.agreement !== null && s.agreement < RANK_MIN_AGREEMENT) return 'inconsistent_choices';
  if (diff < RANK_MIN_DIFFERENTIATION) return 'no_clear_pattern';
  return null;
}

function reasons(
  student: Profile,
  path: Profile,
  contributions: Fit['contributions'],
  doors: DoorJson[],
  strong: string[],
  goodMarks: boolean
): Reason[] {
  const out: Reason[] = [];
  const topStudent = [...RIASEC_ORDER].sort((a, b) => student[b] - student[a] || RIASEC_ORDER.indexOf(a) - RIASEC_ORDER.indexOf(b)).slice(0, 3);
  const shared = topStudent.filter((t) => path[t] >= 0.5);
  if (contributions.interest !== undefined && shared.length) out.push({ code: 'interest_match', types: shared.slice(0, 2) });
  if (contributions.ability !== undefined) {
    const totalW = (Object.keys(contributions) as Term[]).reduce((s, k) => s + WEIGHTS[k], 0);
    if ((contributions.ability * totalW) / WEIGHTS.ability >= ABILITY_REASON_MIN) out.push({ code: 'ability_support', families: strong });
  }
  if (contributions.marks !== undefined && goodMarks) out.push({ code: 'marks_support' });
  const open = doors.filter((d) => d.state === 'open').map((d) => d.to);
  if (open.length) out.push({ code: 'keeps_doors_open', doors: open });
  if (out.length < 2) {
    const strongest = RIASEC_ORDER.reduce((best, t) => (path[t] > path[best] ? t : best));
    out.push({ code: 'path_strength', types: [strongest] });
  }
  return out.slice(0, 3);
}

// recommend.py HEALTH_PLAN_B: a DAE or B.Tech (an engineering route) is never the Plan B of a medical or
// allied health path, nor of any path for a student already in a health stream; a health route is preferred.
const HEALTH_PLAN_B: Record<string, readonly string[]> = {
  pre_medical: ['nursing_diploma_early', 'general_science', 'a_level_medical'],
  a_level_medical: ['pre_medical', 'nursing_diploma_early', 'general_science'],
  nursing_diploma_early: ['pre_medical', 'general_science'],
  medicine: ['nursing_allied', 'pharmacy', 'natural_sciences'],
  nursing_allied: ['medicine', 'pharmacy', 'natural_sciences'],
  pharmacy: ['nursing_allied', 'medicine', 'natural_sciences'],
};
const HEALTH_GROUPS = new Set(['pre_medical', 'a_level_medical', 'nursing_diploma_early', 'matric_tech_health']);
const ENGINEERING_ROUTES = new Set(['dae', 'engineering_technology']);

export function planB(
  id: string,
  topIds: readonly string[],
  rankedAll: readonly string[],
  profiles: Map<string, Profile>,
  currentGroup: string | null = null
): string[] {
  const health = id in HEALTH_PLAN_B || (currentGroup !== null && HEALTH_GROUPS.has(currentGroup));
  const allowed = rankedAll.filter((p) => p !== id && !(health && ENGINEERING_ROUTES.has(p)));
  let others = allowed.filter((p) => !topIds.includes(p));
  if (!others.length) others = allowed;
  if (!others.length) others = rankedAll.filter((p) => p !== id);
  const preferred = others.filter((p) => (HEALTH_PLAN_B[id] ?? []).includes(p));
  if (preferred.length) others = preferred;
  const base = RIASEC_ORDER.map((t) => profiles.get(id)![t]);
  const similarity = (pid: string) => pearson(base, RIASEC_ORDER.map((t) => profiles.get(pid)![t])) ?? -2;
  let best = others[0];
  for (const pid of others.slice(1)) if (similarity(pid) > similarity(best)) best = pid; // earlier rank wins ties
  return [best];
}

/** The same ranking as recommend.recommend (without the fit check and input hash). Throws InsufficientEvidence
 * ("need more play", FR-51) or NotSupported, like the API's 409 and 422. */
export function recommend(
  choices: readonly { pair: string; picked: RiasecCode }[],
  context: Context,
  ability: Record<string, number>,
  data: StreamsData,
  config: ScoringData,
  /** stages.ts: rank exactly `pool`; show only the ids in `show`; at most `limit` cards (recommend.py). */
  { pool, show, limit = 3 }: { pool?: Path[]; show?: ReadonlySet<string>; limit?: number } = {}
): LocalResult {
  let group = SUPPORTED[context.grade];
  if (!group) throw new NotSupported(`class ${context.grade}`);
  const oLevel = group !== '11-12' && (context.situation === 'o_a_level' || context.current_group === 'o_level');
  if (oLevel) group = '9-10';
  const paths = pool ?? data.by_class[group].paths.filter(
    (p) => (!p.boards?.length || (context.board !== null && p.boards.includes(context.board))) && forOLevelStudent(p, oLevel)
  );
  const scores = scoreInterests(choices);
  const diff = differentiation(scores.theta);
  const problem = evidenceProblem(scores, diff);
  const afterExtraWeek = context.weeks_played >= 5;
  if (context.weeks_played < WEEKS_FOR_RESULTS) throw new InsufficientEvidence('too_few_weeks');
  if (problem && !afterExtraWeek) throw new InsufficientEvidence(problem);

  const m3 = config.m3_recommender;
  const minDiff = Number(m3.congruence.min_differentiation.value);
  const subjects = (p: Path) =>
    ((p.subjects?.length ? p.subjects : m3.congruence.marks_subjects?.[p.id]) ?? []).filter((x): x is string => typeof x === 'string');
  const differentiated = diff >= minDiff;
  const fits = paths.map((p) => pathFit(p, scores.theta, ability, context.marks, subjects(p), minDiff));
  const noEvidence = fits.every((f) => Object.keys(f.contributions).length === 0);
  if (noEvidence && !afterExtraWeek) {
    throw new InsufficientEvidence('no_clear_pattern');
  }

  // recommend.py (AUDIT-1-007): with no evidence at all keep streams.json's own order
  const ordered = noEvidence ? fits : [...fits].sort(byFit);
  const shown = show ? ordered.filter((f) => show.has(f.id)) : ordered;
  const top = shown.slice(0, limit);
  const byId = new Map(paths.map((p) => [p.id, p]));
  const profiles = new Map(paths.map((p) => [p.id, p.riasec]));
  const studentPhi = Object.fromEntries(RIASEC_ORDER.map((t) => [t, phi(scores.theta[t])])) as Profile;
  const rankedIds = (shown.length > 1 ? shown : ordered).map((f) => f.id);
  const medium =
    scores.coverage >= 0.8 &&
    diff >= MEDIUM_MIN_DIFFERENTIATION &&
    scores.agreement !== null &&
    scores.agreement >= MEDIUM_MIN_AGREEMENT;
  const thin = !!problem || !differentiated;
  const confidence = !thin && medium ? 'medium' : 'low';
  const bands = m3.fit_bands;

  const ranked = top.map((f): Card => {
    const path = byId.get(f.id)!;
    const doors = doorsFor(f.id, data, context.current_group);
    const band: Band = f.fit >= bands.strong ? 'strong' : f.fit >= bands.good ? 'good' : 'worth_a_look';
    const capped: Band = thin ? 'worth_a_look' : confidence === 'low' && band === 'strong' ? 'good' : band;
    const strong = (path.abilities ?? []).filter((fam) => fam in ability && ability[fam] >= 0);
    return {
      stream_id: f.id,
      fit: round(f.fit),
      fit_band: capped,
      reasons: reasons(studentPhi, path.riasec, f.contributions, doors, strong, (marksSupport(context.marks, subjects(path)) ?? 0) >= GOOD_MARKS),
      doors,
      plan_b: rankedIds.length > 1 ? planB(f.id, top.map((x) => x.id), rankedIds, profiles, context.current_group) : [],
    };
  });
  return { mode: oLevel ? 'alevel' : MODE_FOR[group], confidence, ranked };
}
