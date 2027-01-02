// The dashboard's API client (docs/api/openapi.yaml). The session is an HttpOnly cookie set by the API, so
// this code never sees it: every call sends `credentials: 'include'`, and changes also send the CSRF token
// from GET /auth/staff/me. Errors are RFC 9457 problem+json; screens show them through `errorKey`.

export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8000';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly fieldCodes: Record<string, string> = {},
    readonly retryAfter = 0,
  ) {
    super(code);
  }
}

/** Why a page could not load: no access (HTTP 403) or anything else (network, server). */
export type LoadFailure = { status: 'error'; reason?: 'forbidden' | 'other' };

export function loadFailure(err: unknown): LoadFailure {
  return { status: 'error', reason: err instanceof ApiError && err.status === 403 ? 'forbidden' : 'other' };
}

/** The message for a failed load: a 403 is not a network problem, so "try again" would not help (TC-DASH-15). */
export function loadMessageKey(failure: LoadFailure, adminOnly: boolean): string {
  if (failure.reason !== 'forbidden') return 'dash.error';
  return adminOnly ? 'dash.adminOnly' : 'dash.forbidden';
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; csrf?: string };

export async function api<T>(path: string, { method = 'GET', body, csrf }: Options = {}, fetcher: typeof fetch = fetch): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRF-Token'] = csrf;
  let response: Response;
  try {
    response = await fetcher(`${API_URL}/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  if (response.ok) {
    return (response.status === 204 ? undefined : await response.json()) as T;
  }
  let problem: { code?: string; errors?: { field: string; code: string }[] } = {};
  try {
    problem = await response.json();
  } catch {
    // not JSON (a proxy error page): fall back to the status
  }
  const fieldCodes = Object.fromEntries((problem.errors ?? []).map((e) => [e.field, e.code]));
  const retryAfter = Number(response.headers.get('Retry-After') ?? 0) || 0;
  throw new ApiError(response.status, problem.code ?? `http_${response.status}`, fieldCodes, retryAfter);
}

/** The message key for an error from the sign-in screens (all in messages/en.json under auth.errors). */
export function errorKey(error: unknown, field?: string): string {
  if (!(error instanceof ApiError)) return 'auth.errors.generic';
  if (field && error.fieldCodes[field]) return `auth.errors.${error.fieldCodes[field]}`;
  const known = ['sign_in_failed', 'mfa_failed', 'challenge_expired', 'rate_limited', 'reset_link_invalid', 'mfa_setup_needed', 'network'];
  if (known.includes(error.code)) return `auth.errors.${error.code}`;
  if (error.status === 422 && error.fieldCodes.email) return 'auth.errors.email'; // TC-VAL-12: name the field to fix
  if (error.status === 422) return 'auth.errors.check_fields';
  return 'auth.errors.generic';
}

/** Minutes to wait after a 429, rounded up, at least 1. */
export function waitMinutes(error: unknown): number {
  return error instanceof ApiError ? Math.max(1, Math.ceil(error.retryAfter / 60)) : 1;
}

// ------------------------------------------------------------------------------- staff sign-in calls
export type Me = { email: string; role: string; school_id: string | null; csrf_token: string };
export type Challenge = { mfa_challenge_id: string; mfa_setup_required: boolean };
export type Setup = { setup_key: string; otpauth_uri: string };

export const staffAuth = {
  me: () => api<Me>('/auth/staff/me'),
  login: (email: string, password: string) => api<Challenge>('/auth/staff/login', { method: 'POST', body: { email, password } }),
  setup: (challenge: string) => api<Setup>('/auth/staff/mfa/setup', { method: 'POST', body: { mfa_challenge_id: challenge } }),
  verify: (challenge: string, code: string) =>
    api<void>('/auth/staff/mfa', { method: 'POST', body: { mfa_challenge_id: challenge, code } }),
  logout: (csrf: string) => api<void>('/auth/staff/logout', { method: 'POST', csrf }),
  requestReset: (email: string) => api<{ message_key: string }>('/auth/staff/password-reset', { method: 'POST', body: { email } }),
  /** Is the link still good? Asked when it is opened; does not use it up. */
  checkReset: (token: string) => api<void>('/auth/staff/password-reset:check', { method: 'POST', body: { token } }),
  confirmReset: (token: string, newPassword: string) =>
    api<void>('/auth/staff/password-reset:confirm', { method: 'POST', body: { token, new_password: newPassword } }),
};

// ------------------------------------------------------------------------------------ small helpers
/** The reset or invite token from a link like /reset#token=Ab3..., or null. */
export function tokenFromHash(hash: string): string | null {
  const match = /^#token=([0-9A-Za-z]{22})$/.exec(hash);
  return match ? match[1] : null;
}

/** Digits only, at most 6 (people paste "123 456"). */
export function cleanCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6);
}

/** The setup key in groups of four, easier to type: ABCD EFGH ... */
export function groupKey(key: string): string {
  return key.replace(/(.{4})(?=.)/g, '$1 ');
}

// One strict email rule, the same as the API's (backend/api/src/rahyaab_api/emails.py, TC-VAL-11). Spaces typed
// before or after are trimmed here; the API refuses them (code `spaces`) for any other caller.
const EMAIL_LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const EMAIL_LABEL = /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const EMAIL_TLD = /^([A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$/;
const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com', 'dispostable.com', 'fakeinbox.com', 'getnada.com', 'guerrillamail.com', 'guerrillamail.net', 'maildrop.cc',
  'mailinator.com', 'sharklasers.com', 'temp-mail.org', 'tempmail.com', 'throwawaymail.com', 'trashmail.com', 'yopmail.com',
]);

/** null when the email is fine, else why: `format`, or `disposable` (a throwaway inbox) for a new account. */
export function emailProblem(raw: string, { newAccount = false } = {}): 'format' | 'disposable' | null {
  const value = raw.trim();
  if (value.length > 254 || value.split('@').length !== 2) return 'format';
  const [local, domain] = value.split('@');
  if (local.length < 1 || local.length > 64 || !EMAIL_LOCAL.test(local)) return 'format';
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every((l) => EMAIL_LABEL.test(l)) || !EMAIL_TLD.test(labels[labels.length - 1])) return 'format';
  const lower = labels.map((l) => l.toLowerCase());
  if (newAccount && lower.some((_, i) => i < lower.length - 1 && DISPOSABLE_DOMAINS.has(lower.slice(i).join('.')))) return 'disposable';
  return null;
}

export function looksLikeEmail(value: string): boolean {
  return emailProblem(value) === null;
}

// ------------------------------------------------------------------------------------ dashboard calls
export type ClassSummary = {
  id: string;
  school: string;
  grade: number;
  section: string;
  name: string;
  enrolled: number;
  started: number;
  blueprint_ready: number;
  not_shown: number;
  open_flags: number;
};
export type RosterRow = {
  student_id: string;
  nickname: string;
  name: string | null;
  roll_number: string | null;
  started: boolean;
  week: number;
  top_path_id: string | null;
  top_path: string | null;
  confidence: 'high' | 'medium' | 'low' | null;
  flags: string[];
};
export type StudentSummary = {
  roster: RosterRow;
  class_name: string;
  school: string;
  consent_method: string | null;
  recommendation: {
    confidence: 'high' | 'medium' | 'low';
    provisional: boolean;
    created_at: string;
    ranked: { stream_id: string; name: string; fit_band: string }[];
  } | null;
  top_interests: string[];
};
/** FR-111: one course on the student's own list, and what a teacher confirmed. */
export type CourseRow = {
  course_id: string;
  title: string;
  status: 'saved' | 'started' | 'finished';
  updated_at: string;
  confirmed_status: 'started' | 'finished' | null;
  confirmed_at: string | null;
};

/** A course can be confirmed once it is started, and again if the student moved on since (TC-COURSE-06). */
export const canConfirm = (c: CourseRow): boolean => c.status !== 'saved' && c.confirmed_status !== c.status;

export type Flag = {
  id: string;
  student_id: string;
  nickname: string;
  name: string | null;
  roll_number: string | null;
  class_id: string;
  class_name: string;
  type: string;
  created_at: string;
};

export type ConsentForm = {
  serial: string;
  kind: 'parent' | 'self';
  status: 'printed' | 'recorded' | 'claimed' | 'expired';
  age_band: string | null;
  research_opt_in: boolean | null;
  teacher_visible: boolean | null;
  recorded_at: string | null;
  recorded_by: string | null;
  claimed_at: string | null;
  nickname: string | null;
  name: string | null;
  roll_number: string | null;
  expires_at: string;
};
export type PrintedForms = { count: number; first: string; last: string; password: string; files: { name: string; content: string }[] };
export type RecordForm = { age_band: string; research_opt_in: boolean; teacher_visible: boolean };

export type StaffRow = {
  id: string;
  email: string;
  display_name: string | null;
  role: 'teacher' | 'counsellor' | 'school_admin';
  status: 'active' | 'invited' | 'locked' | 'disabled';
  two_step: boolean;
  classes: { id: string; name: string }[];
  is_you: boolean;
};
export type SchoolClass = { id: string; grade: number; section: string; name: string; code_expires_at: string; code_live: boolean; active: boolean; enrolled: number; teachers: string[] };
export type SchoolSettings = { id: string; name: string; teachers_create_classes: boolean };
export type NewCode = { class_id: string; class_code: string; expires_at: string };
export type StaffChange = { class_ids?: string[]; display_name?: string | null; disabled?: boolean; force_password_reset?: true; reset_two_step?: true };

/** GET /admin/plan (FR-107): the licence in force, else the one that ended last; all null when none. */
export type SchoolPlan = {
  kind: 'pilot' | 'institution' | null;
  seats: number | null;
  seats_used: number;
  starts_at: string | null;
  ends_at: string | null;
  active: boolean;
};

/** FR-115: a course the school adds for its own students (D-14). */
export type SchoolCourseIn = {
  title: string;
  provider: string;
  summary: string;
  url: string | null;
  mode: 'online' | 'physical' | 'both';
  cost: 'free' | 'school_paid' | 'paid';
  paths: string[];
  min_class: number | null;
  class_ids: string[] | null;
  topics: string[];
};
export type SchoolCourse = SchoolCourseIn & { id: string; created_at: string; updated_at: string };

/** The server's field rules (routers/school_courses.py), so most mistakes show before sending. */
export function courseProblems(c: SchoolCourseIn): Record<string, string> {
  const problems: Record<string, string> = {};
  const title = c.title.trim();
  const provider = c.provider.trim();
  if (title.length < 3 || title.length > 80) problems.title = 'length';
  if (provider.length < 2 || provider.length > 80) problems.provider = 'length';
  if (c.summary.trim().length > 200) problems.summary = 'length';
  const url = (c.url ?? '').trim();
  if (url) {
    let host = '';
    try {
      const parsed = new URL(url);
      host = parsed.protocol === 'https:' && !parsed.username ? parsed.hostname : '';
    } catch {
      host = '';
    }
    if (!host.includes('.') || /^[\d.]+$/.test(host) || url.length > 300) problems.url = 'format';
  }
  if (c.paths.length === 0) problems.paths = 'required';
  else if (c.paths.length > 6) problems.paths = 'too_many';
  if (c.topics.length > 10) problems.topics = 'too_many';
  return problems;
}

export const school = {
  plan: () => api<SchoolPlan>('/admin/plan'),
  settings: () => api<SchoolSettings>('/admin/school'),
  saveSettings: (teachersCreate: boolean, csrf: string) =>
    api<SchoolSettings>('/admin/school', { method: 'PATCH', body: { teachers_create_classes: teachersCreate }, csrf }),
  courses: () => api<SchoolCourse[]>('/admin/courses'),
  addCourse: (course: SchoolCourseIn, csrf: string) => api<SchoolCourse>('/admin/courses', { method: 'POST', body: course, csrf }),
  editCourse: (id: string, course: SchoolCourseIn, csrf: string) =>
    api<SchoolCourse>(`/admin/courses/${encodeURIComponent(id)}`, { method: 'PATCH', body: course, csrf }),
  removeCourse: (id: string, csrf: string) => api<void>(`/admin/courses/${encodeURIComponent(id)}`, { method: 'DELETE', csrf }),
  staff: () => api<StaffRow[]>('/admin/staff'),
  invite: (email: string, role: StaffRow['role'], classIds: string[], csrf: string) =>
    api<StaffRow>('/admin/staff', { method: 'POST', body: { email, role, class_ids: classIds }, csrf }),
  change: (staffId: string, change: StaffChange, csrf: string) =>
    api<StaffRow>(`/admin/staff/${encodeURIComponent(staffId)}`, { method: 'PATCH', body: change, csrf }),
  /** Signs the person out for good and deletes their name, email and password; classes and students stay. */
  remove: (staffId: string, csrf: string) => api<void>(`/admin/staff/${encodeURIComponent(staffId)}`, { method: 'DELETE', csrf }),
  classes: () => api<SchoolClass[]>('/admin/classes'),
  addClass: (grade: number, section: string, teacherIds: string[], csrf: string) =>
    api<NewCode>('/admin/classes', { method: 'POST', body: { grade, section, teacher_ids: teacherIds }, csrf }),
  newCode: (classId: string, csrf: string) => api<NewCode>('/admin/codes:rotate', { method: 'POST', body: { class_id: classId }, csrf }),
};

/** Section names as the API accepts them: 1 to 8 letters or digits. */
export function validSection(section: string): boolean {
  return /^[A-Za-z0-9]{1,8}$/.test(section.trim());
}

export const PARENT_BANDS = ['13-15', '16-17'] as const;
export const ADULT_BANDS = ['18-19', '20-24', '25+'] as const;

export const dash = {
  classes: () => api<ClassSummary[]>('/dash/classes'),
  /** Every student of a class the caller may see, page by page (100 at a time). */
  roster: async (classId: string): Promise<RosterRow[]> => {
    const rows: RosterRow[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
      const page: { items: RosterRow[]; next_cursor: string | null } = await api(
        `/dash/classes/${encodeURIComponent(classId)}/roster?limit=100${query}`,
      );
      rows.push(...page.items);
      cursor = page.next_cursor;
    } while (cursor);
    return rows;
  },
  summary: (studentId: string) => api<StudentSummary>(`/dash/students/${encodeURIComponent(studentId)}/summary`),
  /** FR-12: a one-time code (24 hours) for the student to move to a new phone; shown once. */
  relinkCode: (studentId: string, csrf: string) =>
    api<{ relink_code: string; expires_at: string }>(`/dash/students/${encodeURIComponent(studentId)}/relink-code`, {
      method: 'POST',
      csrf,
    }),
  courses: (studentId: string) => api<CourseRow[]>(`/dash/students/${encodeURIComponent(studentId)}/courses`),
  confirmCourse: (studentId: string, courseId: string, csrf: string) =>
    api<CourseRow>(
      `/dash/students/${encodeURIComponent(studentId)}/courses/${encodeURIComponent(courseId)}/confirm`,
      { method: 'POST', csrf },
    ),
  flags: () => api<Flag[]>('/dash/flags'),
  resolveFlag: (flagId: string, csrf: string) =>
    api<{ id: string }>(`/dash/flags/${encodeURIComponent(flagId)}`, { method: 'PATCH', body: { resolved: true }, csrf }),
  forms: (classId: string) => api<ConsentForm[]>(`/dash/classes/${encodeURIComponent(classId)}/consent-slips`),
  printForms: (classId: string, count: number, kind: 'parent' | 'self', csrf: string) =>
    api<PrintedForms>(`/dash/classes/${encodeURIComponent(classId)}/consent-slips`, { method: 'POST', body: { count, kind }, csrf }),
  recordForm: (classId: string, serial: string, form: RecordForm, csrf: string) =>
    api<ConsentForm>(`/dash/classes/${encodeURIComponent(classId)}/consent-slips/${encodeURIComponent(serial)}:record`, {
      method: 'POST',
      body: form,
      csrf,
    }),
  /** A plain link: the browser sends the session cookie and saves the file the API names. */
  exportUrl: (classId: string) => `${API_URL}/v1/dash/classes/${encodeURIComponent(classId)}/export.csv`,
};

// ------------------------------------------------------------------------- running a class (FR-116 to FR-126)
export const GAME_IDS = ['valley-explorer', 'apna-mela', 'naya-shehar'] as const;
export type ClassPage = 'students' | 'progress' | 'results' | 'settings' | 'forms';
export type Channel = 'sms' | 'email' | 'whatsapp';
export type Relation = 'mother' | 'father' | 'guardian';
export type ChannelState = { channel: Channel; configured: boolean; test_only: boolean };
export type HubOptions = { can_create_class: boolean; display_name: string | null; channels: ChannelState[] };
export type MessageState = { channel: Channel; status: string; error: string | null; at: string };
export type ConsentStatus = 'approved' | 'pending' | 'rejected' | 'expired' | 'revoked' | 'not_asked';
export type Enrolled = {
  student_id: string;
  name: string | null;
  roll_number: string | null;
  nickname: string;
  joined_at: string;
  consent: ConsentStatus;
  consent_method: string | null;
  request_id: string | null;
  requested_at: string | null;
  responded_at: string | null;
  link_expires_at: string | null;
  message: MessageState | null;
  contact_relation: string | null;
  email_hint: string | null;
};
export type Enrolment = { class_id: string; class_name: string; students: Enrolled[]; counts: Record<string, number> };
export type GameState = { game_id: string; status: 'not_started' | 'in_progress' | 'skipped' | 'completed'; percent: number };
export type ClassProgress = {
  class_id: string;
  class_name: string;
  students: {
    student_id: string;
    name: string | null;
    roll_number: string | null;
    nickname: string;
    class_name: string;
    recorded: boolean;
    games: GameState[];
    overall_percent: number;
    current_game: string | null;
    updated_at: string | null;
  }[];
  totals: { game_id: string; name: string; completed: number; in_progress: number; skipped: number; not_started: number }[];
  all_completed: number;
  waiting_for_consent: number;
};
export type ClassSettings = {
  id: string;
  name: string;
  school: string;
  active: boolean;
  auto_approve_results: boolean;
  code_expires_at: string;
  code_live: boolean;
  code_viewable: boolean;
  enrolled: number;
  teachers: string[];
};
export type ClassCode = { class_id: string; class_code: string | null; expires_at: string; live: boolean };
export type Ask = { student_ids: string[] | null; purpose: string; terms: string; days: number };
export type Asked = { batch_id: string; asked: number; students: { student_id: string; result: 'asked' | 'has_consent' | 'pending' | 'no_email'; messages: Record<string, string> }[] };
export type SendResult = { shared: boolean; reason: string | null; messages: Record<string, string> };
export type History = {
  requests: { id: string; purpose: string; status: ConsentStatus; requested_at: string; expires_at: string; responded_at: string | null; relation: string | null }[];
  messages: (MessageState & { kind: string; attempts: number })[];
};
export type ResultRow = {
  release_id: string;
  student_id: string;
  name: string | null;
  roll_number: string | null;
  nickname: string;
  top_path: string;
  confidence: 'high' | 'medium' | 'low';
  created_at: string;
  status: 'pending' | 'approved' | 'rejected';
  mode: 'teacher' | 'automatic' | null;
  decided_at: string | null;
  reason: string | null;
  shared_at: string | null;
  link: 'none' | 'live' | 'ended';
  link_expires_at: string | null;
  views: number;
  message: MessageState | null;
  has_contact: boolean;
};
export type Review = ResultRow & {
  title: string;
  cards: { name: string; band: string; reasons: string[]; plan_b: string; notes: string[] }[];
  /** What the family reads below the cards, already in words (guidance.py). */
  sections: { title: string; items: { name: string; notes: string[] }[] }[];
  evidence: string[];
  games: GameState[];
  problem: 'no_consent' | 'superseded' | 'games_incomplete' | null;
};

/** The name to show for a student: their name, or the nickname for someone who joined before names were asked. */
export const who = (s: { name: string | null; nickname: string }): string => s.name ?? s.nickname;

/** The API's rule for a parent's email (contacts.py), checked before sending; the key of the message, or null. */
export function contactProblem(email: string): 'missing' | 'emailError' | null {
  if (!email.trim()) return 'missing';
  return emailProblem(email) ? 'emailError' : null;
}

const enc = encodeURIComponent;
export const hub = {
  options: () => api<HubOptions>('/dash/options'),
  saveMe: (displayName: string | null, csrf: string) => api<HubOptions>('/dash/options', { method: 'PATCH', body: { display_name: displayName }, csrf }),
  createClass: (grade: number, section: string, csrf: string) => api<ClassCode>('/dash/classes', { method: 'POST', body: { grade, section }, csrf }),
  settings: (classId: string) => api<ClassSettings>(`/dash/classes/${enc(classId)}/settings`),
  saveSettings: (classId: string, body: { active?: boolean; auto_approve_results?: boolean }, csrf: string) =>
    api<ClassSettings>(`/dash/classes/${enc(classId)}/settings`, { method: 'PATCH', body, csrf }),
  code: (classId: string) => api<ClassCode>(`/dash/classes/${enc(classId)}/code`),
  rotateCode: (classId: string, csrf: string) => api<ClassCode>(`/dash/classes/${enc(classId)}/code:rotate`, { method: 'POST', csrf }),
  students: (classId: string) => api<Enrolment>(`/dash/classes/${enc(classId)}/students`),
  saveIdentity: (studentId: string, body: { name: string; roll_number: string }, csrf: string) =>
    api<void>(`/dash/students/${enc(studentId)}/identity`, { method: 'PATCH', body, csrf }),
  saveContact: (studentId: string, body: { relation: Relation; email: string }, csrf: string) =>
    api<void>(`/dash/students/${enc(studentId)}/contact`, { method: 'PUT', body, csrf }),
  progress: (classId: string) => api<ClassProgress>(`/dash/classes/${enc(classId)}/progress`),
  template: () => api<{ purpose: string; terms: string; days: number }>('/dash/consent-template'),
  ask: (classId: string, body: Ask, csrf: string) => api<Asked>(`/dash/classes/${enc(classId)}/consent-requests`, { method: 'POST', body, csrf }),
  resendRequest: (id: string, csrf: string) => api<SendResult>(`/dash/consent-requests/${enc(id)}:resend`, { method: 'POST', body: {}, csrf }),
  revokeRequest: (id: string, csrf: string) => api<void>(`/dash/consent-requests/${enc(id)}:revoke`, { method: 'POST', csrf }),
  history: (studentId: string) => api<History>(`/dash/students/${enc(studentId)}/messages`),
  results: (classId: string) => api<ResultRow[]>(`/dash/classes/${enc(classId)}/results`),
  review: (id: string) => api<Review>(`/dash/results/${enc(id)}`),
  approve: (id: string, csrf: string) => api<SendResult>(`/dash/results/${enc(id)}:approve`, { method: 'POST', body: {}, csrf }),
  share: (id: string, csrf: string) => api<SendResult>(`/dash/results/${enc(id)}:share`, { method: 'POST', body: {}, csrf }),
  reject: (id: string, reason: string | null, csrf: string) => api<void>(`/dash/results/${enc(id)}:reject`, { method: 'POST', body: { reason }, csrf }),
  stopSharing: (id: string, csrf: string) => api<void>(`/dash/results/${enc(id)}:stop`, { method: 'POST', csrf }),
};

/** A blinded vignette for the counsellor panel (FR-79): no name, no gender. */
export interface Vignette {
  id: string;
  grade: number;
  board: string;
  current_group: string | null;
  riasec: Record<string, number>;
  abilities: Record<string, 'developing' | 'solid' | 'strong'>;
  options: { id: string; name: string }[];
  ranked_streams: string[] | null;
  synthetic: boolean;
}

export const research = {
  vignettes: () => api<Vignette[]>('/research/vignettes'),
  label: (vignetteId: string, ranked: string[], csrf: string) =>
    api<{ vignette_id: string }>('/research/labels', { method: 'POST', body: { vignette_id: vignetteId, ranked_streams: ranked }, csrf }),
  /** A plain link: the browser sends the session cookie and saves the ZIP (FR-85). */
  exportUrl: () => `${API_URL}/v1/research/export`,
};

// ------------------------------------------------------------------------------------------- routes
/** The pages of one class, in the order of the side menu. */
export const CLASS_PAGES = ['class', 'students', 'progress', 'results', 'settings', 'forms'] as const;
export type ClassRoute = { page: (typeof CLASS_PAGES)[number]; id: string };
export type Route =
  | { page: 'classes' }
  | { page: 'missing' }
  | ClassRoute
  | { page: 'school'; part?: 'invite' | 'classes' }
  | { page: 'plan' }
  | { page: 'courses' }
  | { page: 'panel' }
  | { page: 'research' }
  | { page: 'student'; id: string; classId: string | null };

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** Who the address says it is for: #/admin/school, #/teacher/classes. Only a label: access is decided by the
 * account (homeFor and the API), never by the address. */
const AREAS: Record<string, string> = { school_admin: 'admin', teacher: 'teacher' };
let area = '';

/** Every link made after this names the signed-in person's side of the dashboard. */
export function setArea(role: string | null): void {
  area = (role && AREAS[role]) || '';
}

/** The page for an address hash like #/teacher/class/<id>; an address that is no page is `missing`. The
 * admin or teacher part may be left out, so older links still open. */
export function parseRoute(address: string): Route {
  const hash = address.replace(/^#\/(?:admin|teacher)(?=\/|$)/, '#');
  const cls = new RegExp(`^#/class/(${UUID})$`).exec(hash);
  if (cls) return { page: 'class', id: cls[1] };
  if (['', '#', '#/', '#/classes'].includes(hash)) return { page: 'classes' };
  if (hash === '#/school') return { page: 'school' };
  if (hash === '#/school/invite') return { page: 'school', part: 'invite' };
  if (hash === '#/school/classes') return { page: 'school', part: 'classes' };
  if (hash === '#/plan') return { page: 'plan' };
  if (hash === '#/courses') return { page: 'courses' };
  if (hash === '#/panel') return { page: 'panel' };
  if (hash === '#/research') return { page: 'research' };
  const inside = new RegExp(`^#/class/(${UUID})/(students|progress|results|settings|forms)$`).exec(hash);
  if (inside) return { page: inside[2] as ClassPage, id: inside[1] };
  const student = new RegExp(`^#/student/(${UUID})(?:[?]class=(${UUID}))?$`).exec(hash);
  if (student) return { page: 'student', id: student[1], classId: student[2] ?? null };
  return { page: 'missing' };
}

export function routeHash(route: Route): string {
  const path = routePath(route);
  return area ? `#/${area}${path.slice(1)}` : path;
}

function routePath(route: Route): string {
  if (route.page === 'class') return `#/class/${route.id}`;
  if (route.page === 'students' || route.page === 'progress' || route.page === 'results' || route.page === 'settings' || route.page === 'forms')
    return `#/class/${route.id}/${route.page}`;
  if (route.page === 'school') return route.part ? `#/school/${route.part}` : '#/school';
  if (route.page === 'plan') return '#/plan';
  if (route.page === 'courses') return '#/courses';
  if (route.page === 'panel') return '#/panel';
  if (route.page === 'research') return '#/research';
  if (route.page === 'student') return `#/student/${route.id}${route.classId ? `?class=${route.classId}` : ''}`;
  return '#/classes';
}

/** Researchers see only the research page (the API refuses them student pages); the panel page is for
 * counsellors and teachers, and nobody else sees the research page. */
export function homeFor(role: string, route: Route): Route {
  if (role === 'researcher') return { page: 'research' };
  if (route.page === 'research') return { page: 'classes' };
  if (route.page === 'panel' && !PANEL_ROLES.includes(role)) return { page: 'classes' };
  if ((route.page === 'school' || route.page === 'plan' || route.page === 'courses') && role !== 'school_admin') return { page: 'classes' };
  return route;
}

export const PANEL_ROLES: readonly string[] = ['counsellor', 'teacher'];

/** Why a panel ranking can't be saved yet: a rank left empty, or the same path twice. */
export function rankProblem(ranked: readonly string[]): 'missing' | 'repeated' | null {
  if (ranked.some((r) => !r)) return 'missing';
  return new Set(ranked).size === ranked.length ? null : 'repeated';
}

/** Whole days since an ISO date, never negative. */
export function daysSince(iso: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000));
}

/** Percentage, rounded, 0 when there is nobody. */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((100 * part) / whole) : 0;
}

/** What the Plan page (D-13) says: the kind, seats used of seats, the end date and days left. */
export type PlanView =
  | { state: 'none' }
  | {
      state: 'active' | 'ended';
      kind: 'pilot' | 'institution';
      seats: { used: number; total: number | null; percent: number | null; full: boolean };
      endsOn: string;
      daysLeft: number;
      soon: boolean;
    };

const SOON_DAYS = 30; // shortcut: a fixed 30-day warning; make it a setting if schools ask for more notice

export function planView(plan: SchoolPlan, now: Date = new Date()): PlanView {
  if (!plan.kind || !plan.ends_at) return { state: 'none' };
  const daysLeft = plan.active ? Math.max(0, Math.ceil((new Date(plan.ends_at).getTime() - now.getTime()) / 86_400_000)) : 0;
  const total = plan.seats;
  return {
    state: plan.active ? 'active' : 'ended',
    kind: plan.kind,
    seats: { used: plan.seats_used, total, percent: total === null ? null : percent(plan.seats_used, total), full: total !== null && plan.seats_used >= total },
    endsOn: new Date(plan.ends_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }),
    daysLeft,
    soon: plan.active && daysLeft <= SOON_DAYS,
  };
}

/** The bands a form may take: Form A (parent) is for 13 to 17, Form C (adult student) for 18 and over. */
export function bandsFor(kind: 'parent' | 'self'): readonly string[] {
  return kind === 'parent' ? PARENT_BANDS : ADULT_BANDS;
}

/** The password in groups as the API makes it (K7QP-M2XD-...); the last group is typed back to confirm. */
export function lastGroup(password: string): string {
  return password.split('-').pop() ?? '';
}

/** A downloadable file from the base64 the API sends (an encrypted .xlsx). */
export function fileUrl(content: string): string {
  const bytes = Uint8Array.from(atob(content), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  return URL.createObjectURL(blob);
}
