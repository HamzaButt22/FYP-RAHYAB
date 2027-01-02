import { describe, expect, it } from 'vitest';

import { ApiError, bandsFor, canConfirm, loadFailure, loadMessageKey, courseProblems, type CourseRow, type SchoolCourseIn, daysSince, homeFor, lastGroup, parseRoute, percent, planView, rankProblem, routeHash, setArea, validSection, type SchoolPlan } from './api';
import { lookup } from './i18n';

const ID = '0b5e8a52-3f0e-4c4b-9d1a-2f6d7e8a9b01';
const CLASS = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';

describe('dashboard addresses', () => {
  it('reads and writes the page from the address', () => {
    expect(parseRoute(`#/class/${ID}`)).toEqual({ page: 'class', id: ID });
    expect(parseRoute(`#/student/${ID}?class=${CLASS}`)).toEqual({ page: 'student', id: ID, classId: CLASS });
    expect(parseRoute(`#/student/${ID}`)).toEqual({ page: 'student', id: ID, classId: null });
    for (const route of [parseRoute(`#/class/${ID}`), parseRoute(`#/student/${ID}?class=${CLASS}`)]) {
      expect(parseRoute(routeHash(route))).toEqual(route);
    }
  });

  it('has the panel and research pages, and sends each role to a page it may use (FR-79, FR-85)', () => {
    expect(parseRoute('#/panel')).toEqual({ page: 'panel' });
    expect(parseRoute('#/research')).toEqual({ page: 'research' });
    expect(routeHash({ page: 'panel' })).toBe('#/panel');
    expect(routeHash({ page: 'research' })).toBe('#/research');
    expect(homeFor('researcher', { page: 'classes' })).toEqual({ page: 'research' }); // no student pages
    expect(homeFor('researcher', { page: 'panel' })).toEqual({ page: 'research' });
    expect(homeFor('teacher', { page: 'research' })).toEqual({ page: 'classes' });
    expect(homeFor('school_admin', { page: 'panel' })).toEqual({ page: 'classes' }); // the panel is counsellors and teachers
    expect(homeFor('counsellor', { page: 'panel' })).toEqual({ page: 'panel' });
  });

  it('TC-RES-01 a panel ranking needs three different paths', () => {
    expect(rankProblem(['a', 'b', 'c'])).toBeNull();
    expect(rankProblem(['a', '', 'c'])).toBe('missing');
    expect(rankProblem(['a', 'a', 'c'])).toBe('repeated');
  });

  it('opens the class list first, and says so when an address is no page', () => {
    for (const hash of ['', '#/', '#/classes']) expect(parseRoute(hash)).toEqual({ page: 'classes' });
    for (const hash of ['#/class/not-an-id', `#/class/${ID}/x`, '#/administrator', '#/admin/nothing', `#/student/${ID}?class=x`]) {
      expect(parseRoute(hash)).toEqual({ page: 'missing' });
    }
  });
});

describe('dashboard numbers', () => {
  it('counts whole days and percentages safely', () => {
    const now = new Date('2026-11-18T12:00:00Z');
    expect(daysSince('2026-11-18T08:00:00Z', now)).toBe(0);
    expect(daysSince('2026-11-10T12:00:00Z', now)).toBe(8);
    expect(daysSince('2026-11-19T12:00:00Z', now)).toBe(0); // a clock a little ahead never shows -1
    expect(percent(19, 34)).toBe(56);
    expect(percent(0, 0)).toBe(0);
  });
});

describe('dashboard text', () => {
  it('has a label and a next step for every flag the API can send', () => {
    const types = ['not_started', 'stalled', 'mixed_signals', 'low_confidence', 'quality', 'route_question', 'help_requested', 'age_mismatch'];
    for (const type of types) {
      expect(lookup(`flags.${type}.label`)).not.toBe(`flags.${type}.label`);
      expect(lookup(`flags.${type}.action`)).not.toBe(`flags.${type}.action`);
    }
  });

  it('has words for every confidence, fit band, interest type and consent method', () => {
    const keys = [
      ...['high', 'medium', 'low'].map((c) => `confidence.${c}`),
      ...['strong', 'good', 'worth_a_look'].map((f) => `fit.${f}`),
      ...'RIASEC'.split('').map((code) => `interest.${code}`),
      ...['parent_link', 'school_form', 'otp', 'in_app', 'self'].map((m) => `student.consent.${m}`),
    ];
    for (const key of keys) expect(lookup(key)).not.toBe(key);
  });
});

describe('admin and teacher addresses', () => {
  it('say whose side it is, and open with or without that part', () => {
    try {
      setArea('school_admin');
      expect(routeHash({ page: 'school', part: 'invite' })).toBe('#/admin/school/invite');
      setArea('teacher');
      expect(routeHash({ page: 'classes' })).toBe('#/teacher/classes');
      expect(routeHash({ page: 'results', id: ID })).toBe(`#/teacher/class/${ID}/results`);
      setArea('researcher');
      expect(routeHash({ page: 'research' })).toBe('#/research');
    } finally {
      setArea(null);
    }
    for (const side of ['admin', 'teacher']) {
      expect(parseRoute(`#/${side}`)).toEqual({ page: 'classes' });
      expect(parseRoute(`#/${side}/class/${ID}`)).toEqual({ page: 'class', id: ID });
    }
    expect(parseRoute('#/admin/school')).toEqual({ page: 'school' });
  });

  it('give no extra access: the account decides', () => {
    expect(homeFor('teacher', parseRoute('#/admin/school'))).toEqual({ page: 'classes' });
  });
});

describe('school setup', () => {
  it('has its own address', () => {
    expect(parseRoute('#/school')).toEqual({ page: 'school' });
    expect(routeHash({ page: 'school' })).toBe('#/school');
    for (const part of ['invite', 'classes'] as const) expect(parseRoute(routeHash({ page: 'school', part }))).toEqual({ page: 'school', part });
  });

  it('accepts the section names the API accepts', () => {
    for (const ok of ['B', 'Blue', '9B', 'ABCDEFGH']) expect(validSection(ok)).toBe(true);
    for (const bad of ['', 'TOO-LONG', 'ABCDEFGHI', 'B 2', 'B-1']) expect(validSection(bad)).toBe(false);
  });

  it('has words for every role, status and action', () => {
    const keys = [
      ...['teacher', 'counsellor', 'school_admin'].map((r) => `school.role.${r}`),
      ...['active', 'invited', 'locked', 'disabled'].map((s) => `school.status.${s}`),
      ...['disable', 'resetPassword', 'resetTwoStep', 'remove'].map((a) => `school.confirm.${a}`),
      ...['classes', 'disable', 'enable', 'resetPassword', 'resetTwoStep', 'remove'].map((a) => `school.done.${a}`),
    ];
    for (const key of keys) expect(lookup(key, { email: 'x' })).not.toBe(key);
  });
});

describe('school plan (D-13, FR-107, TC-LIC-03)', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  const base = { kind: 'institution' as const, seats: 5, seats_used: 2, starts_at: '2026-09-01T00:00:00Z', ends_at: '2026-12-31T00:00:00Z', active: true };

  it('has its own address, for school admins only', () => {
    expect(parseRoute('#/plan')).toEqual({ page: 'plan' });
    expect(routeHash({ page: 'plan' })).toBe('#/plan');
    expect(homeFor('school_admin', { page: 'plan' })).toEqual({ page: 'plan' });
    expect(homeFor('teacher', { page: 'plan' })).toEqual({ page: 'classes' });
    expect(homeFor('teacher', { page: 'school' })).toEqual({ page: 'classes' });
    expect(homeFor('school_admin', { page: 'school' })).toEqual({ page: 'school' });
    expect(homeFor('counsellor', { page: 'plan' })).toEqual({ page: 'classes' });
  });

  it('says the kind, seats used, end date and days left', () => {
    const shown = (plan: SchoolPlan) => {
      const v = planView(plan, now);
      if (v.state === 'none') throw new Error('expected a plan');
      return v;
    };
    expect(planView(base, now)).toEqual({ state: 'active', kind: 'institution', seats: { used: 2, total: 5, percent: 40, full: false }, endsOn: '31 Dec 2026', daysLeft: 22, soon: true });
    expect(shown({ ...base, seats_used: 5 }).seats).toEqual({ used: 5, total: 5, percent: 100, full: true });
    expect(shown({ ...base, ends_at: '2027-06-30T00:00:00Z' }).soon).toBe(false); // more than 30 days left
    expect(shown({ ...base, kind: 'pilot', seats: null }).seats).toEqual({ used: 2, total: null, percent: null, full: false });
    expect(planView({ ...base, active: false, ends_at: '2026-11-30T00:00:00Z' }, now)).toMatchObject({ state: 'ended', endsOn: '30 Nov 2026', daysLeft: 0 });
    expect(planView({ kind: null, seats: null, seats_used: 0, starts_at: null, ends_at: null, active: false }, now)).toEqual({ state: 'none' });
  });

  it('has every line the page shows', () => {
    for (const key of ['nav.plan', 'plan.title', 'plan.kind.pilot', 'plan.kind.institution', 'plan.seats', 'plan.seatsLabel', 'plan.kindLabel', 'plan.endsLabel', 'plan.noLimit', 'plan.full', 'plan.ends', 'plan.daysLeft', 'plan.soon', 'plan.ended', 'plan.none', 'plan.seatRule', 'plan.renew']) {
      expect(lookup(key)).not.toBe(key);
    }
  });
});

describe('My courses on the student page (FR-111, TC-COURSE-05)', () => {
  const row = (status: CourseRow['status'], confirmed: CourseRow['confirmed_status'] = null): CourseRow => ({
    course_id: 'phet', title: 'PhET', status, updated_at: '2026-12-09T10:00:00Z', confirmed_status: confirmed, confirmed_at: null,
  });
  it('offers Confirm only for a started or finished course not yet confirmed at that status', () => {
    expect(canConfirm(row('saved'))).toBe(false);
    expect(canConfirm(row('started'))).toBe(true);
    expect(canConfirm(row('started', 'started'))).toBe(false);
    expect(canConfirm(row('finished', 'started'))).toBe(true); // TC-COURSE-06: moved on since
    expect(canConfirm(row('finished', 'finished'))).toBe(false);
  });
  it('has words for every status and the confirm dialog', () => {
    for (const s of ['saved', 'started', 'finished']) expect(lookup(`courses.status.${s}`)).not.toBe(`courses.status.${s}`);
    for (const k of ['title', 'none', 'confirm', 'confirmAsk', 'confirmed', 'why']) expect(lookup(`courses.${k}`)).not.toBe(`courses.${k}`);
  });
});

describe('school courses (D-14, FR-115, TC-SCOURSE-03)', () => {
  const ok: SchoolCourseIn = {
    title: 'Robotics club', provider: 'Our lab', summary: '', url: 'https://example.org/x', mode: 'physical',
    cost: 'school_paid', paths: ['ics'], min_class: null, class_ids: null, topics: [],
  };
  it('has its own address, for school admins only', () => {
    expect(parseRoute('#/courses')).toEqual({ page: 'courses' });
    expect(routeHash({ page: 'courses' })).toBe('#/courses');
    expect(homeFor('teacher', { page: 'courses' })).toEqual({ page: 'classes' });
    expect(homeFor('school_admin', { page: 'courses' })).toEqual({ page: 'courses' });
  });
  it('checks the fields with the same rules as the server', () => {
    expect(courseProblems(ok)).toEqual({});
    expect(courseProblems({ ...ok, url: '' })).toEqual({}); // a link is optional
    expect(courseProblems({ ...ok, title: 'ab', provider: 'x', url: 'http://example.org', paths: [] })).toEqual({
      title: 'length', provider: 'length', url: 'format', paths: 'required',
    });
    expect(courseProblems({ ...ok, url: 'https://localhost/x' }).url).toBe('format');
    expect(courseProblems({ ...ok, paths: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }).paths).toBe('too_many');
  });
  it('has words for every field, choice and problem', () => {
    const keys = [
      'title', 'help', 'responsible', 'none', 'add', 'edit', 'save', 'cancel', 'remove', 'removeAsk', 'added', 'saved',
      'removed', 'inactive', 'tooMany', 'fixFields', 'f.title', 'f.provider', 'f.summary', 'f.url', 'f.urlHelp', 'f.mode',
      'f.cost', 'f.paths', 'f.minClass', 'f.anyClass', 'f.classes', 'f.allClasses', 'f.topics', 'f.topicsHelp',
      'mode.online', 'mode.physical', 'mode.both', 'cost.free', 'cost.school_paid', 'cost.paid',
      'err.length', 'err.format', 'err.required', 'err.too_many', 'err.unknown', 'err.not_allowed',
    ];
    for (const k of keys) expect(lookup(`schoolCourses.${k}`)).not.toBe(`schoolCourses.${k}`);
    expect(lookup('nav.courses')).not.toBe('nav.courses');
  });
});

describe('dashboard load errors', () => {
  it('TC-DASH-15 a 403 on an admin-only page says it is for school admins, not "check your internet"', () => {
    const forbidden = loadFailure(new ApiError(403, 'forbidden'));
    expect(forbidden).toEqual({ status: 'error', reason: 'forbidden' });
    expect(loadMessageKey(forbidden, true)).toBe('dash.adminOnly');
    expect(lookup('dash.adminOnly')).toBe('This page is for school admins only.');
    // A 403 elsewhere (say, another teacher's class) gets a plain no-access message, not the admin one.
    expect(loadMessageKey(forbidden, false)).toBe('dash.forbidden');
    expect(lookup('dash.forbidden')).not.toBe('dash.forbidden');
  });

  it('TC-DASH-15 network and server failures keep the try-again message', () => {
    for (const err of [new TypeError('Failed to fetch'), new ApiError(500, 'http_500'), new ApiError(404, 'not_found')]) {
      const failure = loadFailure(err);
      expect(failure).toEqual({ status: 'error', reason: 'other' });
      expect(loadMessageKey(failure, true)).toBe('dash.error');
    }
  });
});

describe('consent forms', () => {
  it('offers only the bands each form allows', () => {
    expect(bandsFor('parent')).toEqual(['13-15', '16-17']);
    expect(bandsFor('self')).toEqual(['18-19', '20-24', '25+']);
  });

  it('asks for the last group of the password', () => {
    expect(lastGroup('K7QP-M2XD-9RTV-H4NB-W8CA')).toBe('W8CA');
  });

  it('has words for every form kind and status', () => {
    const keys = [
      ...['parent', 'self'].map((k) => `forms.kind.${k}`),
      ...['printed', 'recorded', 'claimed', 'expired'].map((s) => `forms.status.${s}`),
    ];
    for (const key of keys) expect(lookup(key)).not.toBe(key);
  });
});
