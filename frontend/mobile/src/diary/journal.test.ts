/// <reference types="node" />
// Run with `pnpm test`. The week journal, the letter's readability (FR-94, TC-GAME-09) and the Sunday diary (S-09).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MemorySink } from '../game/run.ts';
import {
  addChoice,
  callbackFor,
  choiceFromEvent,
  emptyJournal,
  letterShare,
  percent,
  probit,
  readJournal,
  revealWords,
  scoreInterests,
  topTypes,
  trendOf,
  weekDiary,
  type Journal,
  type JournalChoice,
} from './journal.ts';
import { journalingSink, loadJournal } from './store.ts';

const c = (week: number, pair: string, picked: string, module = 'naya-shehar') => ({ week, module, pair, picked }) as JournalChoice;

function event(over: Partial<{ event_type: string; week: number; practice: boolean; data: Record<string, unknown> }> = {}) {
  return {
    event_type: 'choice_made',
    week: 1,
    practice: false,
    story_version: 'naya-shehar@1.0.0',
    data: { pair: 'S-R', picked: 'S' },
    ...over,
  };
}

test('TC-GAME-09: readable share follows mean SE and can go down', () => {
  assert.equal(Math.round(letterShare(0.6) * 100) / 100, 0.62);
  assert.equal(Math.round(letterShare(0.45) * 100) / 100, 0.85);
  assert.equal(Math.round(letterShare(0.55) * 100) / 100, 0.69);
  assert.equal(letterShare(1.3), 0);
  assert.equal(letterShare(0.35), 1);
  assert.equal(letterShare(0.1), 1);
});

test('probit matches known values', () => {
  assert.ok(Math.abs(probit(0.5)) < 1e-9);
  assert.ok(Math.abs(probit(0.975) - 1.959964) < 1e-5);
  assert.ok(Math.abs(probit(0.01) + 2.326348) < 1e-5);
});

test('the scorer matches the server interim scorer (interests.py)', () => {
  const empty = scoreInterests([]);
  // p = 0.5, theta = 0, se = sqrt(0.25 / 1) / pdf(0) = 1.2533
  assert.ok(Math.abs(empty.meanSe - 1.2533141) < 1e-6);
  assert.equal(letterShare(empty.meanSe), 0, 'the letter starts unreadable');

  const s = scoreInterests([c(1, 'R-S', 'S'), c(1, 'R-S', 'S'), c(1, 'I-S', 'I')]);
  // S: wins 2 of 3 -> p = 2.5 / 4 = 0.625
  assert.ok(Math.abs(s.theta.S - probit(0.625)) < 1e-12);
  assert.equal(s.comparisons.S, 3);
  assert.equal(s.wins.R, 0);
  assert.equal(s.choices, 3);
});

test('more consistent choices make the letter more readable; surprises can blur it', () => {
  const steady: JournalChoice[] = [];
  const pairs = ['R-I', 'R-A', 'R-S', 'R-E', 'R-C', 'I-A', 'I-S', 'I-E', 'I-C', 'A-S', 'A-E', 'A-C', 'S-E', 'S-C', 'E-C'];
  const order = ['S', 'A', 'I', 'E', 'C', 'R']; // a fixed preference
  for (let rep = 0; rep < 2; rep++) {
    for (const p of pairs) {
      const [a, b] = p.split('-');
      steady.push(c(1, p, order.indexOf(a) < order.indexOf(b) ? a : b));
    }
  }
  const one = letterShare(scoreInterests(steady.slice(0, 15)).meanSe);
  const two = letterShare(scoreInterests(steady).meanSe);
  assert.ok(one > 0 && two > one, `${one} then ${two}`);
  assert.deepEqual(topTypes(scoreInterests(steady)), ['S', 'A', 'I']);
});

test('choiceFromEvent keeps scored forced choices only', () => {
  assert.deepEqual(choiceFromEvent(event()), { week: 1, module: 'naya-shehar', pair: 'R-S', picked: 'S' });
  assert.equal(choiceFromEvent(event({ practice: true })), null, 'practice never counts (FR-14)');
  assert.equal(choiceFromEvent(event({ event_type: 'reaction' })), null);
  assert.equal(choiceFromEvent(event({ data: { pair: 'R-S', picked: 'A' } })), null, 'picked must be in the pair');
  assert.equal(choiceFromEvent(event({ data: { pair: 'R-R', picked: 'R' } })), null);
  assert.equal(choiceFromEvent(event({ data: {} })), null);
});

test('readJournal drops broken entries', () => {
  const j = readJournal({ choices: [c(1, 'S-R', 'S'), { week: 9, module: 'x', pair: 'R-S', picked: 'S' }, 'junk', null] });
  assert.deepEqual(j.choices, [c(1, 'R-S', 'S')]);
  assert.deepEqual(readJournal(null), emptyJournal());
  assert.deepEqual(readJournal('nope'), emptyJournal());
});

test('the journaling sink tees events to the outbox and choices to the journal', () => {
  const store = new Map<string, unknown>();
  const kv = { get: <T,>(k: string) => (store.get(k) as T) ?? null, set: (k: string, v: unknown) => void store.set(k, v) };
  const outbox = new MemorySink();
  const sink = journalingSink(outbox, kv, 'stu-1');
  const base = { event_id: 'e', schema_version: '3.0.0' as const, session_id: 's', run_id: 'r', seq: 0, story_version: 'apna-mela@1.0.0', content_version: 'c', monotonic_ms: 0, wall_clock_utc_min: '2026-12-04T10:00Z', input_type: 'touch' as const, a11y_mode: false };
  sink.add({ ...base, week: 2, practice: false, event_type: 'choice_made', data: { pair: 'A-S', picked: 'A' } });
  sink.add({ ...base, week: 2, practice: false, event_type: 'run_start' });
  sink.add({ ...base, week: 0, practice: true, event_type: 'choice_made', data: { pair: 'A-S', picked: 'S' } });
  assert.equal(outbox.events.length, 3, 'every event still reaches the outbox');
  assert.deepEqual(loadJournal(kv, 'stu-1').choices, [c(2, 'A-S', 'A', 'apna-mela')]);
  assert.deepEqual(loadJournal(kv, 'stu-2').choices, [], 'students on a shared phone are kept apart');
});

test('a failing journal never stops the outbox', () => {
  const kv = { get: () => null, set: () => { throw new Error('disk full'); } };
  const outbox = new MemorySink();
  const sink = journalingSink(outbox, kv, 'stu-1');
  const e = { event_id: 'e', schema_version: '3.0.0' as const, session_id: 's', run_id: 'r', seq: 0, week: 1, story_version: 'x@1', content_version: 'c', event_type: 'choice_made' as const, monotonic_ms: 0, wall_clock_utc_min: '2026-12-04T10:00Z', input_type: 'touch' as const, a11y_mode: false, practice: false, data: { pair: 'R-S', picked: 'R' } };
  assert.doesNotThrow(() => sink.add(e));
  assert.equal(outbox.events.length, 1);
});

test('callback: a pair seen again this week, else the latest earlier choice', () => {
  const all = [c(1, 'R-S', 'S'), c(1, 'A-E', 'E'), c(2, 'R-S', 'R'), c(2, 'I-C', 'I')];
  assert.deepEqual(callbackFor(all, 2), { week: 1, picked: 'S', over: 'R', kind: 'changed' });
  const same = [c(1, 'R-S', 'S'), c(2, 'R-S', 'S')];
  assert.deepEqual(callbackFor(same, 2), { week: 1, picked: 'S', over: 'R', kind: 'again' });
  const none = [c(1, 'A-E', 'E'), c(2, 'I-C', 'I')];
  assert.deepEqual(callbackFor(none, 2), { week: 1, picked: 'E', over: 'A', kind: 'earlier' });
  assert.equal(callbackFor(all, 1), null, 'week 1 has nothing earlier to remember');
  assert.equal(callbackFor([c(0, 'R-S', 'S'), c(1, 'R-S', 'S')], 1), null, 'the practice week is not remembered');
});

test('weekDiary: trend, leaning and top types', () => {
  let j: Journal = emptyJournal();
  for (const p of ['S-R', 'S-I', 'S-A', 'S-E', 'S-C', 'A-R']) {
    const [a] = p.split('-');
    j = addChoice(j, c(1, p, a));
  }
  const w1 = weekDiary(j, 1);
  assert.equal(w1.trend, 'first');
  assert.equal(w1.choices, 6);
  assert.equal(w1.leaning, 'S');
  assert.equal(w1.before, 0);
  assert.ok(w1.after > 0);
  assert.equal(w1.top[0], 'S');

  for (const p of ['S-R', 'S-I', 'S-A', 'S-E', 'S-C', 'A-I']) j = addChoice(j, c(2, p, p.split('-')[0]));
  const w2 = weekDiary(j, 2);
  assert.equal(w2.trend, 'sharper');
  assert.ok(w2.after > w2.before);
  assert.equal(w2.callback?.kind, 'again');

  const quiet = weekDiary(j, 3);
  assert.equal(quiet.trend, 'same', 'a week with no choices changes nothing');
  assert.equal(quiet.leaning, null);
});

test('trendOf: the letter can blur again, and small moves read as the same', () => {
  assert.equal(trendOf(0, 0.3, true), 'first');
  assert.equal(trendOf(0.6, 0.7, false), 'sharper');
  assert.equal(trendOf(0.7, 0.55, false), 'blurrier');
  assert.equal(trendOf(0.7, 0.71, false), 'same');
  assert.equal(trendOf(0.7, 0.69, false), 'same');
});

test('revealWords: stable, monotonic and complete', () => {
  const lines = ['I like to build things with my hands', 'People come to me for help'];
  const count = (ws: ReturnType<typeof revealWords>) => ws.flat().filter((w) => w.readable).length;
  assert.equal(count(revealWords(lines, 0)), 0);
  assert.equal(count(revealWords(lines, 1)), 14);
  assert.equal(count(revealWords(lines, 0.5)), 7);
  const small = revealWords(lines, 0.3).flat();
  const big = revealWords(lines, 0.7).flat();
  small.forEach((w, i) => w.readable && assert.ok(big[i].readable, 'a word once readable stays readable as the share grows'));
  assert.deepEqual(revealWords(lines, 0.5), revealWords(lines, 0.5));
  assert.equal(revealWords(lines, 1)[0].map((w) => w.text).join(' '), lines[0]);
});

test('percent never overstates', () => {
  assert.equal(percent(0), 0);
  assert.equal(percent(0.001), 1);
  assert.equal(percent(0.996), 99);
  assert.equal(percent(1), 100);
  assert.equal(percent(0.62), 62);
});
