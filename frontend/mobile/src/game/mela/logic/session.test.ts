/// <reference types="node" />
// Run with `pnpm test`. Apna Mela's saved game: a damaged save never opens half-way or onto an empty screen.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { content } from './content.ts';
import { PHASES, Session, type Profile } from './session.ts';
import { MemoryKV, SaveCorrupt, Saves } from './storage.ts';

const KEY = 'apna_mela.v1.';

async function open(change?: (p: Profile) => void, raw: Record<string, string> = {}) {
  const kv = new MemoryKV();
  const saves = new Saves(kv);
  await saves.init();
  new Session(content, saves).newGame(1, 'Test', false);
  await saves.flush();
  if (change) {
    const p = JSON.parse(kv.data.get(`${KEY}profile`)!) as Profile;
    change(p);
    kv.data.set(`${KEY}profile`, JSON.stringify(p));
  }
  for (const [name, text] of Object.entries(raw)) kv.data.set(KEY + name, text);
  const again = new Saves(kv);
  await again.init();
  return { kv, saves: again, s: new Session(content, again) };
}

/** What the screens read for the place a session is at; throws if any of it is missing. */
function draw(s: Session) {
  const p = s.progress;
  for (const id of p.stalls_today) assert.ok(content.stallById[id].short);
  for (const e of s.profile!.board) assert.ok(content.stallById[e.stall].short);
  if (s.phase === 'visit') {
    assert.ok(content.stallById[p.stall as string].bg);
    assert.ok(s.currentStep(), 'a visit always has a card');
  }
  if (s.phase === 'map') assert.ok(s.chooseStall(s.availableStalls()[0]), 'the map always lets a stall be chosen');
  if (s.phase === 'diary') assert.ok(s.diaryItem(), 'the diary always has a question');
}

test('any damaged place still opens on a screen that can be drawn', async () => {
  const stall = content.stalls[0].id;
  const places: unknown[] = [null, 'x', [], {}, { stall: 'gone' }, { stall }, { stall, step: 99 }, { stall, step: -3, sub: 'x' },
    { stalls_today: ['gone', stall, stall] }, { stalls_today: 'x', diary_index: 99 }, { stalls_today: content.stalls.slice(0, 4).map((x) => x.id), stall },
    { day: 'x', step: 'y', visit: 9, diary_index: -1 }];
  for (const phase of [...PHASES, 'nowhere']) {
    for (const place of places) {
      const whole = place && typeof place === 'object' && !Array.isArray(place);
      const { s } = await open((p) => Object.assign(p, {
        progress: whole ? { ...p.progress, phase, ...(place as object) } : place, board: [{ stall: 'gone' }, null], avatar: 'z', lights: null,
      }));
      assert.equal(s.load(), true);
      draw(s);
    }
  }
});

test('a healthy save is not changed by opening it', async () => {
  const { s } = await open((p) => Object.assign(p.progress, { phase: 'map', stalls_today: [content.stalls[2].id], visit: 1 }));
  s.load();
  assert.equal(s.phase, 'map');
  assert.deepEqual(s.progress.stalls_today, [content.stalls[2].id]);
  assert.equal(s.profile!.nickname, 'Test');
  assert.equal(s.profile!.avatar, 1);
});

test('an unreadable record is reported and never leaves a half-open game', async () => {
  const damaged: Record<string, string>[] = [{ riasec: '{"wh' }, { riasec: '"text"' }, { profile: '[]' }, { bigfive: '7' }];
  for (const raw of damaged) {
    const { s, saves, kv } = await open(undefined, raw);
    assert.throws(() => s.load(), SaveCorrupt);
    assert.equal(s.active, false);
    // "Try again" reads the phone again, so a record that is readable now opens.
    kv.data.delete(KEY + Object.keys(raw)[0]);
    await saves.init();
    assert.equal(s.load(), !('profile' in raw));
  }
});
