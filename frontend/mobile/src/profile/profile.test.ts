/// <reference types="node" />
// Run with `pnpm test`. The profile rules for S-05, and that every label the screen can show exists.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  BOARDS,
  MARKS_SUBJECTS,
  SITUATIONS,
  CLASSES,
  changedFields,
  groupKind,
  groupLabelKey,
  groupsFor,
  needsGroup,
  parseMark,
  saveWithCheckIn,
  withClass,
} from './profile.ts';

const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8'));
const streams = JSON.parse(
  readFileSync(new URL('../../../../design/game/frameworks/streams.json', import.meta.url), 'utf8'),
);

function has(key: string): boolean {
  let node: unknown = en;
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'string';
}

test('each class chooses from the right kind of group', () => {
  assert.equal(groupKind(8), 'none');
  assert.equal(groupKind(9), 'matric');
  assert.equal(groupKind(10), 'matric');
  assert.equal(groupKind(11), 'intermediate');
  assert.equal(groupKind(12), 'intermediate');
});

test('only changed fields are sent, and clearing a field sends null', () => {
  const before = { grade: 9, board: 'FBISE', current_group: null, situation: null, marks: null };
  assert.deepEqual(changedFields(before, before), {});
  assert.deepEqual(changedFields(before, { ...before, current_group: 'matric_science_bio' }), {
    current_group: 'matric_science_bio',
  });
  assert.deepEqual(changedFields({ ...before, situation: 'dae' }, before), { situation: null });
});

test('home asks for the group only when the class has groups and none is set', () => {
  assert.equal(needsGroup(null), false);
  assert.equal(needsGroup({ grade: 8, current_group: null, groups: [] }), false);
  assert.equal(needsGroup({ grade: 9, current_group: null, groups: ['matric_science_bio'] }), true);
  assert.equal(needsGroup({ grade: 9, current_group: 'matric_science_cs', groups: ['matric_science_cs'] }), false);
});

test('every group, board and situation the screen can show has an English label', () => {
  for (const p of streams.by_class['8'].paths) assert.ok(has(groupLabelKey(9, p.id)), `missing ${p.id}`);
  for (const p of streams.by_class['9-10'].paths) assert.ok(has(groupLabelKey(11, p.id)), `missing ${p.id}`);
  for (const b of BOARDS) assert.ok(has(`profile.boards.${b}`), `missing board ${b}`);
  for (const s of SITUATIONS) assert.ok(has(`profile.situations.${s}`), `missing situation ${s}`);
  // The situations are the same list as streams.json (FR-104).
  assert.deepEqual([...SITUATIONS], streams.situations.items.map((i: { id: string }) => i.id));
});

test('TC-SCORE-17 a mark is a number from 0 to 100, or left empty', () => {
  assert.equal(parseMark(''), null);
  assert.equal(parseMark('  '), null);
  assert.equal(parseMark('85'), 85);
  assert.equal(parseMark('72.5'), 72.5);
  assert.equal(parseMark('100'), 100);
  assert.equal(parseMark('0'), 0);
  for (const bad of ['101', '-1', 'abc', '7O', '1e2', '85%', '50.123']) assert.equal(parseMark(bad), 'invalid', bad);
});

test('TC-SCORE-17 marks are sent as a whole set only when they change; none left clears them', () => {
  const before = { grade: 9, board: 'FBISE', current_group: null, situation: null, marks: { math: 80 } };
  assert.deepEqual(changedFields(before, { ...before, marks: { math: 80 } }), {});
  assert.deepEqual(changedFields(before, { ...before, marks: { math: 80, physics: 70 } }), {
    marks: { math: 80, physics: 70 },
  });
  assert.deepEqual(changedFields(before, { ...before, marks: {} }), { marks: null });
});

test('TC-SCORE-17 every subject has a label, and the server and scorer use the same subjects', () => {
  for (const s of MARKS_SUBJECTS) assert.ok(has(`profile.marks.subjects.${s}`), `missing subject ${s}`);
  const api = readFileSync(new URL('../../../../backend/api/src/rahyaab_api/routers/profile.py', import.meta.url), 'utf8');
  const listed = /Subject = Literal\[([^\]]+)\]/.exec(api)?.[1] ?? '';
  assert.deepEqual(listed.split(',').map((x) => x.trim().replace(/"/g, '')), [...MARKS_SUBJECTS]);
});

test('TC-EDGE-11 every situation has a short note for Results, and none is missing in en.json', () => {
  for (const s of SITUATIONS) assert.equal(typeof en.profile.situationNote?.[s], 'string', s);
});

// ------------------------------------------------------------------ class check-in (FR-101, S-31)
test('TC-EDGE-10 the groups follow the class and board picked on the screen, as the API checks them', () => {
  assert.deepEqual([...CLASSES], [8, 9, 10, 11, 12]);
  assert.deepEqual(groupsFor(streams, 8, 'FBISE'), []);
  const fbise9 = groupsFor(streams, 9, 'FBISE');
  assert.ok(fbise9.includes('matric_science_bio') && fbise9.includes('matric_tech_trade'));
  assert.ok(!fbise9.includes('matric_tech_health')); // Punjab only (profile.py groups_for)
  assert.ok(groupsFor(streams, 10, 'PUNJAB').includes('matric_tech_health'));
  assert.ok(groupsFor(streams, 11, null).includes('pre_medical'));
  assert.ok(!groupsFor(streams, 11, null).includes('matric_science_bio'));
});

test('TC-EDGE-10 a new class keeps the group only when that class can have it', () => {
  const nine = { grade: 9, board: 'FBISE', current_group: 'matric_science_cs', situation: null, marks: null };
  assert.equal(withClass(streams, nine, 10).current_group, 'matric_science_cs');
  assert.deepEqual(withClass(streams, nine, 11), { ...nine, grade: 11, current_group: null });
  assert.deepEqual(changedFields(nine, withClass(streams, nine, 11)), { grade: 11, current_group: null });
});

test('TC-EDGE-10 when a check-in is due, saving confirms the class even if nothing changed', () => {
  assert.deepEqual(saveWithCheckIn({}, 9, true), { grade: 9 });
  assert.deepEqual(saveWithCheckIn({}, 9, false), {});
  assert.deepEqual(saveWithCheckIn({ grade: 10 }, 10, true), { grade: 10 });
  for (const key of ['checkInTitle', 'checkInBody', 'checkInAction']) assert.ok(has(`home.${key}`), key);
});
