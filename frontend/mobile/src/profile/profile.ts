// The student's profile (S-05, FR-101, FR-104) as GET /v1/me/profile returns it, and the small rules the
// "Your details" screen needs. Pure functions, tested with `pnpm test` (profile.test.ts).

/** The classes Rahyaab serves (FR-04); the class check-in picks one of them (FR-101). */
export const CLASSES = [8, 9, 10, 11, 12] as const;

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
  /** The name and roll number the teacher knows the student by (FR-116); null until given, or with no class. */
  name?: string | null;
  roll_number?: string | null;
  class_name?: string | null;
  school?: string | null;
  teachers?: string[];
  grade: number;
  board: string | null;
  current_group: string | null;
  /** Class 11-12: the Matric group from before (kept by the server when the class changed, or given here). */
  previous_group?: string | null;
  district: string | null;
  age_band: string;
  situation: Situation | null;
  /** Optional percentages the student entered (FR-08), or null. */
  marks: Marks | null;
  /** The current-group ids this student's class can choose from (empty for class 8). */
  groups: string[];
  /** Home asks "Has your class changed?" (FR-101): 9 months after joining or the last check-in. */
  check_in_due?: boolean;
}

/** What the app calls the student: the nickname they chose, else their first name. A student with no nickname
 * has an automatic label on the server ("Student 12"), which nobody wants to be greeted with. */
export function calledName(p: Pick<Profile, 'nickname' | 'name'>): string {
  const automatic = /^Student [A-Za-z0-9/-]+$/.test(p.nickname);
  return p.name && (automatic || !p.nickname) ? p.name.split(' ')[0] : p.nickname;
}

/** In a class, but the name or roll number is still missing (joined before January 2027). */
export const needsIdentity = (p: Profile | null): boolean => !!p?.class_name && (!p.name || !p.roll_number);

/** The marks a student may enter, in this order on screen (the API and scorer use the same keys). */
export const MARKS_SUBJECTS = ['overall', 'math', 'physics', 'chemistry', 'biology', 'computer', 'english', 'urdu'] as const;
export type Subject = (typeof MARKS_SUBJECTS)[number];
export type Marks = Partial<Record<Subject, number>>;

/** The fields the screen edits. */
export type Details = Pick<Profile, 'grade' | 'board' | 'current_group' | 'situation' | 'marks'> & { previous_group?: string | null };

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
  for (const key of ['grade', 'board', 'current_group', 'situation'] as const) {
    if (before[key] !== after[key]) (out as Record<string, unknown>)[key] = after[key];
  }
  // Only a class 11-12 student has a Matric group behind them; the API refuses it for anyone else.
  if (after.grade >= 11 && (before.previous_group ?? null) !== (after.previous_group ?? null)) out.previous_group = after.previous_group ?? null;
  if (!sameMarks(before.marks, after.marks)) out.marks = after.marks && Object.keys(after.marks).length ? after.marks : null;
  return out;
}

/** Home asks a class 9-12 student for their group until it is set (the results need it for Biology). */
export function needsGroup(profile: Pick<Profile, 'grade' | 'current_group' | 'groups'> | null): boolean {
  return !!profile && profile.groups.length > 0 && profile.current_group === null;
}

type StreamsLevels = { by_class: Record<string, { paths: { id: string; boards?: string[] }[] }> };

/** The groups a class can choose from on a board, the same rule as the API's groups_for (profile.py): class
 * 9-10 a Matric group (the class 8 paths), class 11-12 an Intermediate stream (the class 9-10 paths); a path
 * with `boards` only on those boards. The screen uses it as soon as the class or board is changed. */
export function groupsFor(data: StreamsLevels, grade: number, board: string | null): string[] {
  const level = groupKind(grade) === 'matric' ? '8' : groupKind(grade) === 'intermediate' ? '9-10' : null;
  if (!level) return [];
  return data.by_class[level].paths.filter((p) => !p.boards || (board !== null && p.boards.includes(board))).map((p) => p.id);
}

/** A new class keeps the group only if that class can have it (class 10 to 11 needs a stream, not a Matric group). */
export function withClass(data: StreamsLevels, details: Details, grade: number): Details {
  const fits = details.current_group !== null && groupsFor(data, grade, details.board).includes(details.current_group);
  return { ...details, grade, current_group: fits ? details.current_group : null };
}

/** When a check-in is due, saving sends the class even if it did not change: that confirms it (FR-101). */
export function saveWithCheckIn(patch: Partial<Details>, grade: number, due: boolean): Partial<Details> {
  return due && patch.grade === undefined ? { ...patch, grade } : patch;
}
