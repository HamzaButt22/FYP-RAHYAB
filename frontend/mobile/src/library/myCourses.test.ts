// My courses on the phone (FR-111): kept locally first, sent when online and consented, merged with what the
// server (and the teacher) say.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { type MyCourses, type ServerCourse, applySync, checkTopicsFor, mergeServer, pending, removeCourse, setStatus } from './myCourses.ts';
import type { TopicMap } from './topics.ts';

const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8'));
const MAP = JSON.parse(readFileSync(new URL('./concepts.json', import.meta.url), 'utf8')) as TopicMap;
const T = '2026-12-09T10:00:00.000Z';
const server = (id: string, status: ServerCourse['status'], confirmed: ServerCourse['confirmed_status'] = null): ServerCourse => ({
  course_id: id, title: id, status, updated_at: T, confirmed_status: confirmed, confirmed_at: confirmed ? T : null,
});

test('TC-COURSE-04 saving and moving a course works offline and waits to be sent', () => {
  let list: MyCourses = {};
  list = setStatus(list, 'khan_pk', 'saved', T);
  list = setStatus(list, 'khan_pk', 'started', T);
  assert.equal(list.khan_pk.status, 'started');
  assert.deepEqual(pending(list), [{ id: 'khan_pk', op: 'put', status: 'started' }]);
  list = removeCourse(list, 'khan_pk');
  assert.deepEqual(pending(list), [{ id: 'khan_pk', op: 'delete' }]);
  assert.equal(list.khan_pk.removed, true);
});

test('TC-COURSE-04 after a sync, the server list wins except for changes still waiting', () => {
  let list = setStatus({}, 'phet', 'finished', T);
  list = applySync(list, [{ id: 'phet', op: 'put', status: 'finished' }]);
  assert.deepEqual(pending(list), []);
  list = setStatus(list, 'py4e', 'saved', T); // made offline after the sync
  const merged = mergeServer(list, [server('phet', 'finished', 'started'), server('khan_pk', 'started')]);
  assert.deepEqual(Object.keys(merged).sort(), ['khan_pk', 'phet', 'py4e']);
  assert.equal(merged.phet.confirmed_status, 'started');
  assert.deepEqual(pending(merged), [{ id: 'py4e', op: 'put', status: 'saved' }]);
  // a removed course the server no longer has is forgotten after its delete is sent
  const gone = applySync(removeCourse(merged, 'khan_pk'), [{ id: 'khan_pk', op: 'delete' }]);
  assert.equal(gone.khan_pk, undefined);
});

test('TC-COURSE-06 a finished course offers the after-check for its topics with a quiz', () => {
  const topics = checkTopicsFor(MAP, 'khan_pk', new Set(['cells', 'enzymes']));
  assert.deepEqual(topics.map((t) => t.id).sort(), ['cells', 'enzymes']);
  assert.deepEqual(checkTopicsFor(MAP, 'cs50x', new Set(['cells'])), []);
});

test('TC-COURSE-04 every My courses label exists', () => {
  for (const k of ['title', 'help', 'save', 'saved', 'started', 'finished', 'markStarted', 'markFinished', 'remove',
    'confirmed', 'waiting', 'empty', 'checkAfter', 'open']) {
    assert.equal(typeof en.myCourses?.[k], 'string', k);
  }
});
