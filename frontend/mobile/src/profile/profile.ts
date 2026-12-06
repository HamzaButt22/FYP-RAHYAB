// The student's profile (S-05, FR-101, FR-104) as GET /v1/me/profile returns it, and the small rules the
// "Your details" screen needs. Pure functions, tested with `pnpm test` (profile.test.ts).

export const BOARDS = ['FBISE', 'PUNJAB', 'SINDH', 'KPK', 'BALOCHISTAN', 'AJK', 'CAMBRIDGE', 'OTHER'] as const;
export type Board = (typeof BOARDS)[number];

export const SITUATIONS = [
  'repeating_class',
  'private_candidate',
  'returning_learner',
  'changed_board',
  'o_a_level',
  'dae',
  'madrassa_or_foreign',
] as const;
export type Situation = (typeof SITUATIONS)[number];

export interface Profile {
  student_id: string;
  nickname: string;
  grade: number;
  board: string | null;
  current_group: string | null;
  district: string | null;
  age_band: string;
  situation: Situation | null;
  /** Optional percentages the student entered (FR-08), or null. */
  marks: Marks | null;
  /** The current-group ids this student's class can choose from (empty for class 8). */
  groups: string[];
}

/** The marks a student may enter, in this order on screen (the API and scorer use the same keys). */
export const MARKS_SUBJECTS = ['overall', 'math', 'physics', 'chemistry', 'biology', 'computer', 'english', 'urdu'] as const;
export type Subject = (typeof MARKS_SUBJECTS)[number];
export type Marks = Partial<Record<Subject, number>>;

/** The fields the screen edits. */
export type Details = Pick<Profile, 'board' | 'current_group' | 'situation' | 'marks'>;

/** A typed mark: empty is no mark (null); otherwise a number 0-100 with at most 2 decimals, or 'invalid'. */
export function parseMark(text: string): number | null | 'invalid' {
  const s = text.trim();
  if (!s) return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return 'invalid';
  const n = Number(s);
  return n >= 0 && n <= 100 ? n : 'invalid';
}

const sameMarks = (a: Marks | null, b: Marks | null) =>
  JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());

/** What kind of group a class chooses from: none yet (class 8), a Matric group, or an Intermediate stream. */
export function groupKind(grade: number): 'none' | 'matric' | 'intermediate' {
  if (grade >= 11) return 'intermediate';
  if (grade >= 9) return 'matric';
  return 'none';
}

/** Translation key for a group id: Matric groups have their own names; Intermediate streams reuse stream.*. */
export function groupLabelKey(grade: number, id: string): string {
  return groupKind(grade) === 'matric' ? `profile.group.${id}` : `stream.${id}`;
}

/** Only what changed goes in the merge patch, so saving twice changes nothing. */
export function changedFields(before: Details, after: Details): Partial<Details> {
  const out: Partial<Details> = {};
  for (const key of ['board', 'current_group', 'situation'] as const) {
    if (before[key] !== after[key]) (out as Record<string, unknown>)[key] = after[key];
  }
  if (!sameMarks(before.marks, after.marks)) out.marks = after.marks && Object.keys(after.marks).length ? after.marks : null;
  return out;
}

/** Home asks a class 9-12 student for their group until it is set (the results need it for Biology). */
export function needsGroup(profile: Pick<Profile, 'grade' | 'current_group' | 'groups'> | null): boolean {
  return !!profile && profile.groups.length > 0 && profile.current_group === null;
}
