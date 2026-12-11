// Course suggestions (FR-109, FR-110; RFC-0006 section 2). The app bundles design/game/frameworks/courses.json
// (`pnpm streams` copies it) and ranks it for each student on the phone, from what the phone already has: the
// result's ranked paths, the two strongest interest types and the work values, the class, the courses the
// student finished and their own filters. Nothing new leaves the phone. Plain rules, so every card can say why.
// Never gender (not collected), never paid first, and the order never changes the path results.
// Pure; tested with `pnpm test` (courses.test.ts).

import type { InterestType } from './library.ts';

/** `unknown`: the fee is not published; never shown or filtered as free. */
export type CourseCost = 'free' | 'free_learn_paid_certificate' | 'paid' | 'unknown';
export type CourseStyle = 'self_paced' | 'team' | 'classroom';

export interface Course {
  id: string;
  title: string;
  provider: string;
  provider_type: 'government' | 'university' | 'ngo' | 'nonprofit' | 'company';
  summary: string;
  url: string;
  paths: string[];
  start: 'now' | 'later';
  min_age: number | null;
  min_class: number | null;
  cost: CourseCost;
  cost_note?: string;
  mode: 'online' | 'physical' | 'both';
  cities?: string[];
  language: string[];
  for: 'everyone' | 'girls';
  practical: boolean;
  teacher_tools: string | null;
  types: InterestType[];
  /** 1 beginner, 2 intermediate, 3 university level. */
  level: 1 | 2 | 3;
  style: CourseStyle;
  certificate: boolean;
  /** Good courses to do first; finishing one makes this the next step. */
  after?: string[];
  verification: 'primary' | 'reported' | 'unverified';
  source: string;
  source_url: string;
  last_verified: string;
  check_with?: string;
}

export interface CoursesData {
  version: string;
  courses: Course[];
}

export interface CourseProfile {
  /** The result's ranked path ids, best first; the top 3 are used. */
  paths: string[];
  /** Class 8 to 12. */
  grade: number;
  interests?: InterestType[];
  values?: string[];
  finished?: string[];
  prefs?: { freeOnly?: boolean; onlineOnly?: boolean };
}

export type CourseReason =
  | { kind: 'path'; path: string }
  | { kind: 'next_after'; course: string }
  | { kind: 'interest'; types: InterestType[] }
  | { kind: 'value'; value: string }
  | { kind: 'cost'; cost: 'free' | 'free_learn_paid_certificate' };

export interface Suggestion {
  course: Course;
  when: 'now' | 'later';
  score: number;
  reasons: CourseReason[];
}

const PATH_WEIGHT = [3, 2, 1];
const COST_POINTS: Record<CourseCost, number> = { free: 1, free_learn_paid_certificate: 0.5, paid: 0, unknown: 0 };

/** What each work value (work_values.json) likes in a course. */
const VALUE_FIT: Record<string, (c: Course) => boolean> = {
  independence: (c) => c.style === 'self_paced',
  relationships: (c) => c.style !== 'self_paced',
  support: (c) => c.style === 'classroom' || c.teacher_tools !== null,
  recognition: (c) => c.certificate,
  achievement: (c) => c.practical,
};

/** The course level that suits a class: beginner up to class 9, intermediate in class 10, any after that. */
const levelFor = (grade: number) => (grade <= 9 ? 1 : grade === 10 ? 2 : 3);

// shortcut: age is estimated as class + 5 (the phone does not keep the birth date); use the age band if it is
// ever stored on the phone.
function canStartNow(c: Course, grade: number): boolean {
  return c.start === 'now' && (c.min_class ?? 0) <= grade && (c.min_age ?? 0) <= grade + 5;
}

export function suggestCourses(
  data: CoursesData,
  p: CourseProfile,
  limit: { now: number; later: number } = { now: 5, later: 3 },
): { now: Suggestion[]; later: Suggestion[] } {
  const top = p.paths.slice(0, PATH_WEIGHT.length);
  const finished = new Set(p.finished ?? []);
  const out: Suggestion[] = [];
  for (const c of data.courses) {
    const pathIndex = top.findIndex((id) => c.paths.includes(id));
    if (pathIndex < 0 || finished.has(c.id)) continue;
    if ((p.prefs?.freeOnly && (c.cost === 'paid' || c.cost === 'unknown')) || (p.prefs?.onlineOnly && c.mode === 'physical')) continue;

    const reasons: CourseReason[] = [{ kind: 'path', path: top[pathIndex] }];
    let score = PATH_WEIGHT[pathIndex];
    const doneFirst = c.after?.find((id) => finished.has(id));
    if (doneFirst) {
      score += 1.5;
      reasons.push({ kind: 'next_after', course: doneFirst });
    }
    const types = (p.interests ?? []).filter((t) => c.types.includes(t));
    if (types.length) {
      score += types.length;
      reasons.push({ kind: 'interest', types });
    }
    for (const value of p.values ?? []) {
      if (VALUE_FIT[value]?.(c)) {
        score += 0.5;
        reasons.push({ kind: 'value', value });
      }
    }
    if (c.level > levelFor(p.grade)) score -= 2;
    score += COST_POINTS[c.cost];
    if (c.cost === 'free' || c.cost === 'free_learn_paid_certificate') reasons.push({ kind: 'cost', cost: c.cost });
    out.push({ course: c, when: canStartNow(c, p.grade) ? 'now' : 'later', score, reasons });
  }
  out.sort((a, b) => b.score - a.score); // stable: equal scores keep the file's order
  const now = out.filter((s) => s.when === 'now');
  // A course that costs money (or whose fee is not published) is never first while a free one is listed.
  const free = now.findIndex((s) => s.course.cost === 'free' || s.course.cost === 'free_learn_paid_certificate');
  if (free > 0) now.unshift(...now.splice(free, 1));
  return {
    now: now.slice(0, limit.now),
    later: out.filter((s) => s.when === 'later').slice(0, limit.later),
  };
}

/** A line on a course card: a key in the string table (en.json `courses.*`) and its values. */
export interface CourseFact {
  key: string;
  params?: Record<string, string | number>;
}

/** The plain facts a card shows, in order: cost, where, when the student can start, then labels. */
export function courseFacts(s: Suggestion, grade: number): CourseFact[] {
  const c = s.course;
  const facts: CourseFact[] = [
    c.cost_note ? { key: `courses.cost.${c.cost}`, params: { note: c.cost_note } } : { key: `courses.cost.${c.cost}` },
    c.mode === 'online' ? { key: 'courses.mode.online' } : { key: `courses.mode.${c.mode}`, params: { cities: (c.cities ?? []).join(', ') } },
  ];
  if (s.when === 'now') facts.push({ key: 'courses.start.now' });
  else if (c.start === 'later') facts.push({ key: 'courses.start.later' });
  else if ((c.min_class ?? 0) > grade) facts.push({ key: 'courses.start.class', params: { n: c.min_class ?? 0 } });
  else facts.push({ key: 'courses.start.age', params: { n: c.min_age ?? 0 } });
  if (c.language.includes('ur')) facts.push({ key: 'courses.urdu' });
  if (c.for === 'girls') facts.push({ key: 'courses.forGirls' });
  if (c.certificate) facts.push({ key: 'courses.certificate' });
  return facts;
}

type Kv = { get<T>(key: string): T | null; set(key: string, value: unknown): void };

/** What the last result said about the student, kept on the phone so every page can rank courses offline. */
export interface CourseInputs {
  interests: InterestType[];
  values: string[];
  /** The result's ranked path ids, best first; Skill Labs puts labs for these first (FR-113). */
  paths?: string[];
}
export type CoursePrefs = NonNullable<CourseProfile['prefs']>;

export const loadCourseInputs = (kv: Kv, studentId: string) => kv.get<CourseInputs>(`course_inputs:${studentId}`);
export const saveCourseInputs = (kv: Kv, studentId: string, inputs: CourseInputs) => kv.set(`course_inputs:${studentId}`, inputs);
export const loadCoursePrefs = (kv: Kv, studentId: string) => kv.get<CoursePrefs>(`course_prefs:${studentId}`) ?? {};
export const saveCoursePrefs = (kv: Kv, studentId: string, prefs: CoursePrefs) => kv.set(`course_prefs:${studentId}`, prefs);
