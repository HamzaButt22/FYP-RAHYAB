/// <reference types="node" />
// Run with `pnpm test`. Apna Mela choices -> the agreed events (melaBridge.ts), by playing the real game logic
// through all five days with a bot, and checking every item is listed on the server.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { eventProblems } from './rules.ts';
import { melaItemIds, melaToGameEvents } from './melaBridge.ts';
import { content } from './mela/logic/content.ts';
import { Session, type SessionEvent } from './mela/logic/session.ts';
import { MemoryKV, Saves } from './mela/logic/storage.ts';

async function newSession(research = false) {
  const saves = new Saves(new MemoryKV());
  await saves.init();
  const s = new Session(content, saves);
  s.newGame(1, 'Test', research);
  return { s, saves };
}

/** Plays one whole day like a student who always takes the first stall and the first answer. */
function playDay(s: Session) {
  if (s.phase === 'story') s.storyDone();
  if (s.phase === 'morning') s.morningDone();
  for (let guard = 0; guard < 200 && (s.phase === 'map' || s.phase === 'visit'); guard++) {
    if (s.phase === 'map') {
      assert.ok(s.chooseStall(s.availableStalls()[0]));
      s.arrive();
      continue;
    }
    const step = s.currentStep();
    assert.ok(step);
    const [kind, id] = step;
    if (kind === 'what') {
      const card = content.whatById[id];
      assert.ok(s.recordWhat(id, card.options.map((o) => o.key), card.options[0].key));
    } else if (kind === 'loved') assert.ok(s.recordLoved(id, 4));
    else assert.ok(s.recordHow(id, 'H', 'H'));
  }
  assert.equal(s.phase, 'diary');
  for (let i = 0; i < 20 && s.phase === 'diary'; i++) {
    const item = s.diaryItem();
    assert.ok(item);
    s.recordDiary(item.id, 3);
  }
  assert.equal(s.phase, 'summary');
}

test('a stall pick is a pick out of the stalls still open; a card answer is a pick of three', () => {
  const stall: SessionEvent = { kind: 'stall', day: 1, visit: 1, picked: 'R', offered: ['R', 'I', 'A', 'S', 'E', 'C'] };
  const out = melaToGameEvents(stall);
  assert.equal(out.length, 5);
  assert.ok(out.every((e) => e.type === 'choice_made' && e.itemId === 'mela_stall' && e.data?.picked === 'R'));
  assert.deepEqual(out.map((e) => e.data?.pair), ['R-I', 'R-A', 'R-S', 'R-E', 'R-C']);
  const what = melaToGameEvents({ kind: 'what', day: 2, card: 'W05', picked: 'E', offered: ['S', 'E', 'C'] });
  assert.deepEqual(what.map((e) => e.data?.pair), ['S-E', 'E-C']);
  for (const e of [...out, ...what]) assert.deepEqual(eventProblems(e), []);
});

test('odd input sends nothing and never throws', () => {
  assert.deepEqual(melaToGameEvents({ kind: 'what', day: 1, card: 'x', picked: '?', offered: ['R'] }), []);
  assert.deepEqual(melaToGameEvents({ kind: 'what', day: 1, card: 'x', picked: 'R', offered: [] }), []);
});

test('a whole game: every choice reaches the app once, nothing else does, and the hearts stay home', async () => {
  const { s } = await newSession();
  const seen: SessionEvent[] = [];
  s.onEvent = (e) => seen.push(e);
  const sent: ReturnType<typeof melaToGameEvents> = [];
  s.onEvent = (e) => {
    seen.push(e);
    sent.push(...melaToGameEvents(e));
  };
  for (let day = 1; day <= 5; day++) {
    assert.equal(s.day, day);
    playDay(s);
    s.summaryDone();
  }
  assert.equal(s.phase, 'finale');
  s.finaleDone();
  assert.equal(s.phase, 'results');
  const stalls = seen.filter((e) => e.kind === 'stall');
  const whats = seen.filter((e) => e.kind === 'what');
  assert.equal(stalls.length, 15); // three stalls a day
  assert.equal(whats.length, 20); // the twenty "What would you do?" cards
  assert.equal(sent.length, 60 + 40); // stalls: 5+4+3 pairs a day x 5 days; cards: 2 pairs x 20
  assert.ok(sent.every((e) => e.type === 'choice_made' && (e.itemId === 'mela_stall' || e.itemId === 'mela_what')));
  for (const e of sent) assert.deepEqual(eventProblems(e), []);
  // only real pairs, in the standard order, and a spread wide enough for the server's scorer to rank types
  const valid = new Set(['R-I', 'R-A', 'R-S', 'R-E', 'R-C', 'I-A', 'I-S', 'I-E', 'I-C', 'A-S', 'A-E', 'A-C', 'S-E', 'S-C', 'E-C']);
  const pairs = new Set(sent.map((e) => e.data?.pair as string));
  for (const p of pairs) assert.ok(valid.has(p), p);
  assert.ok(pairs.size >= 12, `only ${pairs.size} of 15 pairs were covered`);
});

test('with research notes off (as the app starts it) no Big Five answer is saved', async () => {
  const { s, saves } = await newSession(false);
  playDay(s);
  assert.equal(saves.exists('bigfive'), false);
  assert.equal(s.consent, false);
});

test('a listener that throws never stops the game, and a repeated answer is sent only once', async () => {
  const { s } = await newSession();
  s.onEvent = () => {
    throw new Error('boom');
  };
  s.storyDone();
  s.morningDone();
  assert.ok(s.chooseStall(s.availableStalls()[0]));
  const [, id] = s.currentStep() as [string, string];
  const card = content.whatById[id];
  const calls: SessionEvent[] = [];
  s.onEvent = (e) => calls.push(e);
  assert.ok(s.recordWhat(id, card.options.map((o) => o.key), card.options[1].key));
  assert.equal(calls.length, 1);
  assert.equal(s.recordWhat(id, card.options.map((o) => o.key), card.options[1].key), false);
  assert.equal(calls.length, 1);
});

test('every item the Mela bridge can send is listed on the server', () => {
  const sql = readFileSync(new URL('../../../../database/seed/dev_seed.sql', import.meta.url), 'utf8');
  for (const id of melaItemIds()) assert.ok(sql.includes(`'${id}'`), `${id} is not in database/seed/dev_seed.sql`);
});
