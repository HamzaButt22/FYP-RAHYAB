/// <reference types="node" />
// Run with `pnpm test`. Course suggestions (FR-109, FR-110, RFC-0006 section 2): ranked for each student's
// profile, worked out on the phone from what the app already has.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { courseFacts, suggestCourses, type CourseProfile, type CoursesData } from './courses.ts';

const source = readFileSync(new URL('../../../../design/game/frameworks/courses.json', import.meta.url), 'utf8');
const bundled = readFileSync(new URL('./courses.json', import.meta.url), 'utf8');
const DATA = JSON.parse(bundled) as CoursesData;
const ids = (list: { course: { id: string } }[]) => list.map((s) => s.course.id);
const ALL = { now: 99, later: 99 };

test('the app carries an up-to-date copy of courses.json (run `pnpm streams` after changing it)', () => {
  assert.equal(bundled, source);
});

test('TC-COURSE-07 two Pre-Medical students with different profiles get different suggestions', () => {
  const a: CourseProfile = { paths: ['pre_medical'], grade: 11, interests: ['I', 'R'], values: ['independence'] };
  const b: CourseProfile = { paths: ['pre_medical'], grade: 9, interests: ['S', 'A'], values: ['relationships'] };
  const sa = suggestCourses(DATA, a, ALL);
  const sb = suggestCourses(DATA, b, ALL);
  assert.notEqual(sa.now[0].course.id, sb.now[0].course.id);
  // Social, likes working with people: hands-on first aid ranks high, but its fee is not published, so a free
  // course comes first (TC-COURSE-01) and first aid second.
  assert.equal(sb.now[0].course.cost, 'free');
  assert.equal(sb.now[1].course.id, 'prcs_first_aid');
  assert.ok(ids(sa.now).indexOf('hhmi_biointeractive') < ids(sa.now).indexOf('prcs_first_aid'));
  // University-level MIT lectures: now for class 11, later for class 9.
  assert.ok(ids(sa.now).includes('mit_ocw'));
  assert.ok(ids(sb.later).includes('mit_ocw') && !ids(sb.now).includes('mit_ocw'));
});

test('TC-COURSE-01 only courses for the student\'s top paths, best path first; each card starts with its path', () => {
  const s = suggestCourses(DATA, { paths: ['business', 'law', 'media', 'medicine'], grade: 12 }, ALL);
  for (const x of [...s.now, ...s.later]) {
    assert.equal(x.reasons[0].kind, 'path');
    assert.ok(['business', 'law', 'media'].some((p) => x.course.paths.includes(p))); // the 4th path is not used
  }
  const first = s.now[0];
  assert.ok(first.course.paths.includes('business'));
  assert.equal(first.course.cost, 'free'); // paid or unknown fees are never first when free options exist
  assert.deepEqual(suggestCourses(DATA, { paths: [], grade: 10 }), { now: [], later: [] });
});

test('TC-COURSE-07 a finished course leads to its next step and is not suggested again', () => {
  const p: CourseProfile = { paths: ['computer_science'], grade: 11, interests: ['I', 'C'] };
  const before = suggestCourses(DATA, p, ALL);
  const after = suggestCourses(DATA, { ...p, finished: ['py4e'] }, ALL);
  assert.ok(!ids(after.now).includes('py4e'));
  const ai = after.now.find((x) => x.course.id === 'cs50_ai');
  assert.deepEqual(ai?.reasons.find((r) => r.kind === 'next_after'), { kind: 'next_after', course: 'py4e' });
  assert.ok(ids(after.now).indexOf('cs50_ai') < ids(before.now).indexOf('cs50_ai'));
});

test('TC-COURSE-07 too-hard courses sink for younger students; age and class rules move courses to "later"', () => {
  const s = suggestCourses(DATA, { paths: ['computer_science'], grade: 10, interests: ['I', 'C'] }, ALL);
  assert.ok(ids(s.later).includes('code_in_place')); // 16 and over; class 10 is about 15
  assert.ok(ids(s.later).includes('digiskills')); // start: later
  assert.ok(ids(s.now).indexOf('py4e') < ids(s.now).indexOf('cs50x')); // beginner before intermediate in class 10
});

test('TC-COURSE-02 the student\'s own choices filter; girls-only programmes are labelled, never hidden', () => {
  const p: CourseProfile = { paths: ['arts_design', 'computer_science'], grade: 11 };
  const free = suggestCourses(DATA, { ...p, prefs: { freeOnly: true } }, ALL);
  assert.ok([...free.now, ...free.later].every((x) => x.course.cost !== 'paid' && x.course.cost !== 'unknown'));
  const online = suggestCourses(DATA, { ...p, prefs: { onlineOnly: true } }, ALL);
  assert.ok([...online.now, ...online.later].every((x) => x.course.mode !== 'physical'));
  const all = suggestCourses(DATA, p, ALL);
  assert.equal(all.now.find((x) => x.course.id === 'technovation_girls')?.course.for, 'girls');
});

test('TC-COURSE-07 reasons name what matched: interests, values and cost', () => {
  const s = suggestCourses(DATA, { paths: ['pre_medical'], grade: 11, interests: ['I', 'R'], values: ['independence'] }, ALL);
  const phet = s.now.find((x) => x.course.id === 'phet');
  assert.deepEqual(phet?.reasons, [
    { kind: 'path', path: 'pre_medical' },
    { kind: 'interest', types: ['I', 'R'] },
    { kind: 'value', value: 'independence' },
    { kind: 'cost', cost: 'free' },
  ]);
  assert.equal(suggestCourses(DATA, { paths: ['pre_medical'], grade: 11 }).now.length, 5); // default 5 now, 3 later
});

test('TC-COURSE-02 each card states its facts plainly: cost, where, when the student can start, labels', () => {
  const pick = (id: string) => DATA.courses.find((c) => c.id === id)!;
  const keys = (id: string, when: 'now' | 'later', grade: number) =>
    courseFacts({ course: pick(id), when, score: 0, reasons: [] }, grade).map((f) => f.key);
  assert.deepEqual(keys('khan_pk', 'now', 9), ['courses.cost.free', 'courses.mode.online', 'courses.start.now', 'courses.urdu']);
  assert.deepEqual(keys('nca_summer_camp', 'now', 9), ['courses.cost.unknown', 'courses.mode.physical', 'courses.start.now', 'courses.urdu']);
  assert.deepEqual(keys('technovation_girls', 'now', 9), ['courses.cost.free', 'courses.mode.online', 'courses.start.now', 'courses.forGirls']);
  assert.deepEqual(keys('cs50x', 'now', 11), ['courses.cost.free_learn_paid_certificate', 'courses.mode.online', 'courses.start.now', 'courses.certificate']);
  assert.equal(keys('navttc', 'later', 10)[2], 'courses.start.later'); // after Matric or at 18
  assert.equal(keys('mit_ocw', 'later', 9)[2], 'courses.start.class');
  assert.equal(keys('code_in_place', 'later', 10)[2], 'courses.start.age');
  const facts = courseFacts({ course: pick('lums_summer_school'), when: 'now', score: 0, reasons: [] }, 10);
  assert.deepEqual(facts[0], { key: 'courses.cost.paid', params: { note: pick('lums_summer_school').cost_note } });
  assert.deepEqual(facts[1], { key: 'courses.mode.physical', params: { cities: 'Lahore' } });
  assert.deepEqual(courseFacts({ course: pick('mit_ocw'), when: 'later', score: 0, reasons: [] }, 9)[2], {
    key: 'courses.start.class',
    params: { n: 11 },
  });
});

test('TC-COURSE-02 every line a card can show is in the string table', () => {
  const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8'));
  const has = (key: string) => key.split('.').reduce((o: any, k) => o?.[k], en) !== undefined;
  for (const course of DATA.courses)
    for (const when of ['now', 'later'] as const)
      for (const grade of [8, 10, 12])
        for (const f of courseFacts({ course, when, score: 0, reasons: [] }, grade)) assert.ok(has(f.key), `${course.id}: ${f.key}`);
  for (const k of ['courses.why.path', 'courses.why.next', 'courses.why.interest', 'courses.why.value', 'courses.title', 'courses.open'])
    assert.ok(has(k), k);
});
