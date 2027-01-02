/// <reference types="node" />
// Run with `pnpm test`. The provisional on-device result (FR-49): what the phone keeps, and what it shows.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import type { Envelope } from '../game/run.ts';
import { loadAnswers, localResult, puzzleSink } from './local.ts';
import type { ScoringData, StreamsData } from './scorer.ts';
import type { StagesData } from './stages.ts';
import type { CoursesData } from '../library/courses.ts';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const STREAMS: StreamsData = read('../library/streams.json');
const SCORING: ScoringData = read('./scoring.json');
const STAGES: StagesData = read('./stages.json');
const COURSES: CoursesData = read('../library/courses.json');

function memoryKv() {
  const m = new Map<string, unknown>();
  return { get: <T,>(k: string) => (m.has(k) ? (m.get(k) as T) : null), set: (k: string, v: unknown) => void m.set(k, v) };
}
let seq = 0;
const event = (event_type: string, more: Partial<Envelope> = {}) =>
  ({ event_type, week: 1, practice: false, a11y_mode: false, seq: seq++, ...more }) as unknown as Envelope;

test('FR-49 the phone keeps scored puzzle answers per student, never practice or accessible-mode ones', () => {
  const kv = memoryKv();
  const passed: Envelope[] = [];
  const sink = puzzleSink({ add: (e) => passed.push(e) }, kv, 'stu-1');
  sink.add(event('task_item_presented', { item_id: 've-1', data: { difficulty: 6 } }));
  sink.add(event('task_result', { item_id: 've-1', data: { family: 'SPA', correct: false, attempt: 1 } }));
  sink.add(event('task_result', { item_id: 've-1', data: { family: 'SPA', correct: true, attempt: 2 } }));
  sink.add(event('task_result', { item_id: 'ns-1', data: { family: 'NUM', correct: true, level: 2, solved: true } }));
  sink.add(event('task_result', { item_id: 'p-1', practice: true, data: { family: 'NUM', correct: true, level: 1 } }));
  sink.add(event('task_result', { item_id: 'a-1', a11y_mode: true, data: { family: 'NUM', correct: true, level: 1 } }));
  sink.add(event('choice_made', { data: { pair: 'R-S', picked: 'R' } }));
  assert.equal(passed.length, 7); // every event still goes to the outbox
  assert.deepEqual(loadAnswers(kv, 'stu-1'), [
    { item_id: 've-1', family: 'SPA', correct: false, difficulty: 1.5, attempt: 1, skipped: false },
    { item_id: 've-1', family: 'SPA', correct: true, difficulty: 1.5, attempt: 2, skipped: false },
    { item_id: 'ns-1', family: 'NUM', correct: true, difficulty: -0.5, attempt: 1, skipped: false },
  ]);
  assert.deepEqual(loadAnswers(kv, 'stu-2'), []); // each student apart on a shared phone
});

const clearChoices = () => {
  // A student who always picks I, then S, then A over the others: a clear pattern, every pair twice.
  const order = ['I', 'S', 'A', 'R', 'E', 'C'] as const;
  const out: { pair: string; picked: (typeof order)[number] }[] = [];
  for (const pair of ['R-I', 'R-A', 'R-S', 'R-E', 'R-C', 'I-A', 'I-S', 'I-E', 'I-C', 'A-S', 'A-E', 'A-C', 'S-E', 'S-C', 'E-C']) {
    const [a, b] = pair.split('-') as [(typeof order)[number], (typeof order)[number]];
    const picked = order.indexOf(a) < order.indexOf(b) ? a : b;
    out.push({ pair, picked }, { pair, picked });
  }
  return out;
};
const profile = { grade: 10, board: 'FBISE', current_group: null, marks: null, situation: null };

test('TC-SCORE-02 offline, a consented student gets a provisional result marked as worked out on the phone', () => {
  const state = localResult({ profile, choices: clearChoices(), answers: [], weeks: 4, values: [] }, STREAMS, SCORING, STAGES, COURSES);
  assert.equal(state.kind, 'ready');
  if (state.kind !== 'ready') return;
  assert.equal(state.result.local, true);
  assert.equal(state.result.provisional, true);
  assert.equal(state.result.ranked.length, 3);
  assert.equal(state.result.current_fit, null); // the fit check comes with the server result
  assert.equal(state.result.weeks_played, 4); // TC-SCORE-22: the Blueprint header and slides work offline too
  assert.deepEqual(state.result.top_interests, ['I', 'S']);
  assert.equal(state.result.guidance?.stage, 'stream'); // the class stage works offline too
});

test('FR-51 offline, too little play still says "one more week", never a guess', () => {
  const early = localResult({ profile, choices: clearChoices(), answers: [], weeks: 3, values: [] }, STREAMS, SCORING, STAGES, COURSES);
  assert.deepEqual(early, { kind: 'more_play', reason: 'too_few_weeks' });
  const few = localResult({ profile, choices: clearChoices().slice(0, 6), answers: [], weeks: 4, values: [] }, STREAMS, SCORING, STAGES, COURSES);
  assert.deepEqual(few, { kind: 'more_play', reason: 'low_coverage' });
  const class7 = localResult({ profile: { ...profile, grade: 7 }, choices: [], answers: [], weeks: 4, values: [] }, STREAMS, SCORING, STAGES, COURSES);
  assert.deepEqual(class7, { kind: 'not_supported' });
});
