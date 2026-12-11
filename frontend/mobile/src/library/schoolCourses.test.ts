// Courses from your school (FR-115): shown in their own section on the path page, never ranked with the bundled
// list; cached on the phone so they show offline.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { checkTopicsFor } from './myCourses.ts';
import { type SchoolCourse, forPath } from './schoolCourses.ts';
import type { TopicMap } from './topics.ts';

const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8'));
const MAP = JSON.parse(readFileSync(new URL('./concepts.json', import.meta.url), 'utf8')) as TopicMap;
const sc = (id: string, paths: string[], min_class: number | null = null, topics: string[] = []): SchoolCourse => ({
  id: `school_${id.padEnd(32, '0')}`, source: 'school', title: id, provider: 'Our lab', summary: '', url: null,
  mode: 'physical', cost: 'school_paid', paths, min_class, topics,
});

test('TC-SCOURSE-04 a path page shows the school courses for that path and class', () => {
  const list = [sc('a', ['ics']), sc('b', ['pre_medical']), sc('c', ['ics', 'pre_engineering'], 11)];
  assert.deepEqual(forPath(list, 'ics', 9).map((c) => c.title), ['a']);
  assert.deepEqual(forPath(list, 'ics', 11).map((c) => c.title), ['a', 'c']);
  assert.deepEqual(forPath([], 'ics', 9), []);
});

test('TC-SCOURSE-05 a finished school course offers the checks for the topics the school picked', () => {
  const withChecks = new Set(['cells', 'enzymes']);
  const course = sc('d', ['pre_medical'], null, ['cells', 'forces_motion']);
  assert.deepEqual(checkTopicsFor(MAP, course.id, withChecks, [course]).map((t) => t.id), ['cells']);
});

test('TC-SCOURSE-04 every school course label exists', () => {
  for (const k of ['title', 'intro', 'cost.free', 'cost.school_paid', 'cost.paid', 'mode.online', 'mode.physical',
    'mode.both', 'gone']) {
    const v = k.split('.').reduce((o: Record<string, unknown> | undefined, p) => o?.[p] as Record<string, unknown>, en.schoolCourses);
    assert.equal(typeof v, 'string', k);
  }
});
