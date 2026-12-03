/// <reference types="node" />
// Run with `pnpm test`. Naya Shehar's save and events on the app's encrypted kv (localStore.ts sheharStore),
// and its engine inside the app: no 7-day wait between weeks, every scored event reaches the host.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { gamePrefix, sheharStore, type LocalKv } from './localStore.ts';
import { GameEngine } from './shehar/game/engine/GameEngine.ts';
import type { StoredEvent } from './shehar/assessment/types.ts';

class MemoryKv implements LocalKv {
  readonly rows = new Map<string, string>();
  get<T>(key: string): T | null {
    const v = this.rows.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }
  set(key: string, value: unknown): void {
    this.rows.set(key, JSON.stringify(value));
  }
  keys(prefix: string): string[] {
    return [...this.rows.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
  remove(key: string): void {
    this.rows.delete(key);
  }
  setMany(entries: readonly (readonly [string, unknown])[]): void {
    for (const [k, v] of entries) this.set(k, v);
  }
}

test('the save lives under the student prefix and committed events reach the listener', () => {
  const kv = new MemoryKv();
  const seen: StoredEvent[] = [];
  const store = sheharStore(kv, gamePrefix('shehar', 'sabc'), (events) => seen.push(...events));
  store.commit({ introSeen: true }, [
    { recordedAt: 'x', sessionId: 's1', measured: true, event: { type: 'reaction', itemId: 'FC-W1-01', week: 1, category: 'S', value: 'okay' } },
  ]);
  assert.equal(store.getKV<boolean>('introSeen'), true);
  assert.ok([...kv.rows.keys()].every((k) => k.startsWith('shehar:sabc:')));
  assert.equal(seen.length, 1);
  assert.deepEqual(store.listEvents().map((e) => e.seq), [1]);
  assert.equal(sheharStore(kv, gamePrefix('shehar', 'sother'), () => undefined).getKV('introSeen'), null);
});

test('start over clears only this student', () => {
  const kv = new MemoryKv();
  kv.set('progress:someone', 1);
  const store = sheharStore(kv, gamePrefix('shehar', 'sabc'), () => undefined);
  store.commit({ introSeen: true });
  store.reset();
  assert.deepEqual([...kv.rows.keys()], ['progress:someone']);
});

test('inside the app a week opens as soon as the one before is done', () => {
  const kv = new MemoryKv();
  const sent: StoredEvent[] = [];
  let now = 1_000_000;
  const engine = new GameEngine(sheharStore(kv, gamePrefix('shehar', 's1'), (e) => sent.push(...e)), () => now, false, () => 'dev', 0);
  engine.startOrResume(0);
  engine.completeSession();
  now += 1000; // a second later, not seven days
  const session = engine.startOrResume(1);
  assert.equal(session.week, 1);
  const step = engine.plan().find((s) => s.kind === 'choice');
  assert.ok(step && step.kind === 'choice');
  engine.recordChoice(step.scenarioId, [step.left, step.right], step.left);
  assert.equal(sent.filter((e) => e.event.type === 'choice_made').length, 1);
  // A reopened engine on the same kv resumes the same week (the save is complete after every action).
  const again = new GameEngine(sheharStore(kv, gamePrefix('shehar', 's1'), () => undefined), () => now, false, () => 'dev', 0);
  assert.equal(again.state.session?.week, 1);
});
