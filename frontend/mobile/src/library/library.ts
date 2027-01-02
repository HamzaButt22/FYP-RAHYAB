// The stream library (S-12, S-13; FR-60, FR-65): every path in design/game/frameworks/streams.json, readable
// offline. The app bundles a copy of that file (streams.json here; `pnpm streams` refreshes it, and
// library.test.ts fails when it is out of date). Pure functions, tested with `pnpm test`.
//
// Only facts that are in streams.json are shown. Subjects per board, cost and most durations are not in the
// data yet, so the page says they are being checked instead of guessing (FR-60's "each fact has a source").

export type InterestType = 'R' | 'I' | 'A' | 'S' | 'E' | 'C';
export type Level = '8' | '9-10' | '11-12';
export type DoorState = 'open' | 'extra_step' | 'closed';

export interface LibraryPath {
  id: string;
  name: string;
  /** Missing on library-only entries (such as O Level), which are never scored. */
  riasec?: Record<InterestType, number>;
  tests?: string[];
  requires?: string[];
  opens?: string[];
  routes_from?: string[];
  examples?: string[];
  duration?: string;
  availability?: string;
  /** Offered on these boards only (such as Punjab's Matric-Tech groups); missing means every board. */
  boards?: string[];
  /** Kept for one "My situation" (FR-104): the A Level bundles, ranked only for O Level students. */
  situations?: string[];
  notes?: string;
  gate_note?: string;
  /** Some facts still need checking per board. */
  verify?: boolean;
  /** Subjects studied, per board code (FBISE, PUNJAB, ...), each list with its source (FR-60). */
  subjects_by_board?: Record<string, { subjects: string[]; source_url: string; last_verified: string }>;
  /** A typical yearly cost range in PKR, always shown as an estimate, with its source (FR-60). */
  cost_estimate?: { min_pkr: number; max_pkr: number; per: 'year' | 'programme'; source_url: string; last_verified: string };
}

export type Fact = 'subjects' | 'duration' | 'cost';

/** The FR-60 facts this path does not have in the data yet (the page says they are being checked). */
export function missingFacts(path: LibraryPath): Fact[] {
  const out: Fact[] = [];
  if (!path.subjects_by_board || Object.keys(path.subjects_by_board).length === 0) out.push('subjects');
  if (!path.duration) out.push('duration');
  if (!path.cost_estimate) out.push('cost');
  return out;
}

export type Verification = 'primary' | 'reported' | 'unverified';

/** An entry rule (marks, subjects) with its source. An unverified one names who to ask instead (`check_with`). */
export interface Gate {
  id: string;
  rule: string;
  applies_to: string[];
  verification: Verification;
  last_verified: string | null;
  source_name?: string;
  check_with?: string;
}

/** What one entry-test name means: who runs it and what it is for. */
export interface TestInfo {
  full_name?: string;
  run_by: string;
  for: string;
  verification: Verification;
  last_verified: string;
  source_name?: string;
  check_with?: string;
}

export interface StreamsData {
  version: string;
  /** `library_paths` are shown in Explore only (never scored), such as O Level after class 8. */
  by_class: Record<Level, { decision: string; paths: LibraryPath[]; library_paths?: LibraryPath[] }>;
  gates: Gate[];
  test_info?: { items: Record<string, TestInfo> };
  doors: {
    destinations: Record<string, { label_key: string }>;
    by_path: Record<string, { to: string; state: DoorState; gates: string[]; route?: string }[]>;
  };
}

export const LEVELS: readonly Level[] = ['8', '9-10', '11-12'];
const TYPES: readonly InterestType[] = ['R', 'I', 'A', 'S', 'E', 'C'];

/** The fields after class 12 are not shown to a class 11-12 student: class 12 is the last stage, with no
 * university guidance (docs/CLASS_WISE_RECOMMENDATIONS.md). Younger students, or an unknown class, see them. */
export const showsFields = (grade: number | null | undefined): boolean => !(typeof grade === 'number' && grade >= 11);

export const levelsFor = (grade: number | null | undefined): readonly Level[] =>
  showsFields(grade) ? LEVELS : LEVELS.filter((l) => l !== '11-12');

/** The level Explore opens on: class 8 chooses a Matric group next; for everyone else the Intermediate streams. */
export function levelForGrade(grade: number | null | undefined): Level {
  return grade === 8 ? '8' : '9-10';
}

/** The path ids a page may name or open: all of them, or without the fields after class 12. */
export function withoutFields(data: StreamsData, ids: readonly string[]): string[] {
  return ids.filter((id) => findPath(data, id)?.level !== '11-12');
}

export function pathsAt(data: StreamsData, level: Level): LibraryPath[] {
  return [...data.by_class[level].paths, ...(data.by_class[level].library_paths ?? [])];
}

export function findPath(data: StreamsData, id: string): { path: LibraryPath; level: Level } | null {
  for (const level of LEVELS) {
    const path = pathsAt(data, level).find((p) => p.id === id);
    if (path) return { path, level };
  }
  return null;
}

/** A path's one name, from streams.json, as the parent page shows it (TC-SHARE-13); null for an id this
 * copy does not know (a newer server), so the caller can fall back. */
export function pathName(data: StreamsData, id: string): string | null {
  return findPath(data, id)?.path.name ?? null;
}

/** The interest types a path suits most, strongest first. */
export function topTypes(path: LibraryPath, n = 3): InterestType[] {
  const r = path.riasec;
  return r ? [...TYPES].sort((a, b) => r[b] - r[a]).slice(0, n) : [];
}

function pearson(a: Record<InterestType, number>, b: Record<InterestType, number>): number {
  const xs = TYPES.map((t) => a[t]);
  const ys = TYPES.map((t) => b[t]);
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = ys.reduce((s, y) => s + y, 0) / ys.length;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0;
}

/** An A Level bundle: only for O Level students (the same test as scorer.ts forOLevelStudent). */
export function isALevelBundle(p: LibraryPath): boolean {
  return (p.situations ?? []).includes('o_a_level') || (p.requires ?? []).some((r) => String(r).startsWith('O Level'));
}

/** What the library needs to know about the student (from the cached profile); any part may be unknown. */
export interface LibraryStudent {
  grade: number | null;
  situation?: string | null;
  current_group?: string | null;
}

/** A class 9 or 10 student on the Matric track (not O Level): A Level bundles are not their next step. */
export function isMatricStudent(s: LibraryStudent | null | undefined): boolean {
  if (!s || s.grade === null || s.grade < 9 || s.grade > 10) return false;
  return s.situation !== 'o_a_level' && s.current_group !== 'o_level';
}

/** Other paths at the same level with the most similar interest profile: worth comparing. A Matric student
 * is not shown A Level bundles (they need O Level first). */
export function similarPaths(data: StreamsData, id: string, n = 2, student?: LibraryStudent | null): LibraryPath[] {
  const found = findPath(data, id);
  const mine = found?.path.riasec;
  if (!found || !mine) return [];
  const matric = isMatricStudent(student);
  return pathsAt(data, found.level)
    .filter((p) => p.id !== id && p.riasec && !(matric && isALevelBundle(p)))
    .map((p) => ({ p, r: pearson(mine, p.riasec!) }))
    .sort((a, b) => b.r - a.r)
    .slice(0, n)
    .map((x) => x.p);
}

/** A next step the path leads to: another path (with its name) or a fixed step such as work. */
export type NextStep = { kind: 'path'; id: string; name: string } | { kind: 'step'; key: string };

export function nextSteps(data: StreamsData, path: LibraryPath): NextStep[] {
  return (path.opens ?? []).map((id) => {
    const target = findPath(data, id);
    return target ? { kind: 'path', id, name: target.path.name } : { kind: 'step', key: `library.next.${id}` };
  });
}

export type Decision = 'matric' | 'inter' | 'university' | 'alevel';
const DECISION: Record<Level, Decision> = { '8': 'matric', '9-10': 'inter', '11-12': 'university' };

/** What a result is choosing (FR-50), from its first path: stored results keep an older mode label, so the
 * path decides. An A Level bundle means an O Level student choosing A Level subjects (FR-104). */
export function decisionFor(data: StreamsData, id: string): Decision | null {
  const found = findPath(data, id);
  if (!found) return null;
  return found.path.situations?.includes('o_a_level') ? 'alevel' : DECISION[found.level];
}

/** What a result card adds under its reasons (FR-50): a class 8 Matric group's Intermediate preview (where it
 * leads), or a class 11-12 field's needs and entry tests. A class 9-10 card shows its doors instead. */
export function cardPreview(data: StreamsData, id: string): { leadsTo: string[]; needs: string[]; tests: string[] } {
  const found = findPath(data, id);
  if (found?.level === '8') {
    return { leadsTo: nextSteps(data, found.path).flatMap((s) => (s.kind === 'path' ? [s.name] : [])), needs: [], tests: [] };
  }
  if (found?.level === '11-12') return { leadsTo: [], needs: found.path.requires ?? [], tests: found.path.tests ?? [] };
  return { leadsTo: [], needs: [], tests: [] };
}

/** The subjects to show: the student's own board when the data has it, otherwise every board we have. */
export function subjectsFor(
  path: LibraryPath,
  board: string | null | undefined,
): [string, { subjects: string[]; source_url: string; last_verified: string }][] {
  const all = Object.entries(path.subjects_by_board ?? {});
  const mine = all.filter(([b]) => b === board);
  return mine.length ? mine : all;
}

/** The doors a class 9-10 path keeps open or closes, with whether the rule still needs checking. A door's
 * destination is a class 11-12 path, so it carries that path's name, as the parent page shows it. */
export function doorsFor(
  data: StreamsData,
  id: string,
): { to: string; name: string; state: DoorState; checkWithSchool: boolean }[] {
  const verification = new Map(data.gates.map((g) => [g.id, g.verification]));
  return (data.doors.by_path[id] ?? []).map((d) => ({
    to: d.to,
    name: pathName(data, d.to) ?? d.to,
    state: d.state,
    // A door resting only on unverified rules is never stated as a rule (streams.json doors description).
    checkWithSchool: d.gates.length > 0 && d.gates.every((g) => verification.get(g) === 'unverified'),
  }));
}

/** The entry rules for this path, verified ones first (an unverified one is shown as "ask <check_with>"). */
export function gatesFor(data: StreamsData, id: string): Gate[] {
  const rank: Record<Verification, number> = { primary: 0, reported: 1, unverified: 2 };
  return data.gates.filter((g) => g.applies_to?.includes(id)).sort((a, b) => rank[a.verification] - rank[b.verification]);
}

/** Each entry test the path lists, with what it means when streams.json explains it. */
export function testsFor(data: StreamsData, path: LibraryPath): { name: string; info: TestInfo | null }[] {
  return (path.tests ?? []).map((name) => ({ name, info: data.test_info?.items[name] ?? null }));
}

/** careers.json (FR-61, tools/careers.py): O*NET occupations the paths lead to, with O*NET's credit line. */
export interface Career {
  code: string;
  /** The plain Grade 6 name students see (career_names.json); `title` is O*NET's, shown as the source. */
  name: string;
  title: string;
  description: string;
  types: InterestType[];
  /** The Pakistani paths that lead to this career (streams.json ids). */
  paths: string[];
}

export interface CareersData {
  onet_version: string;
  attribution: string;
  license_url: string;
  careers: Career[];
}

/** The careers a path can lead to, A to Z by the name students see. */
export function careersFor(data: CareersData, pathId: string): Career[] {
  return data.careers.filter((c) => c.paths.includes(pathId)).sort((a, b) => a.name.localeCompare(b.name));
}

export function findCareer(data: CareersData, code: string): Career | null {
  return data.careers.find((c) => c.code === code) ?? null;
}
