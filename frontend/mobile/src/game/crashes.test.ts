/// <reference types="node" />
// Run with `pnpm test`. Faults that once crashed a game or left it on an empty screen, and storage that fails.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { GAME_PLAN } from './gamePlan.ts';
import { sheharStore, type LocalKv } from './localStore.ts';
import { fitSave, newSave } from './shehar/game/engine/saveGame.ts';
import { GameEngine } from './shehar/game/engine/GameEngine.ts';
import { MemoryStore as SheharMemory } from './shehar/database/store.ts';
import { EventStore } from './valley/services/eventStore.ts';
import { currentStep, fitProgress, type Progress } from './weekLoop.ts';
import { createRun } from './run.ts';
import { CONTRACT_VERSION } from './contract.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

test('leaving Apna Mela never closes the session its screen still reads', () => {
  const source = read('./mela/app/AppContext.tsx');
  const body = source.slice(source.indexOf('const toMenu'), source.indexOf('const continueGame'));
  assert.ok(body.includes('onExit()'));
  assert.ok(!body.includes('.close()'));
});

test('a phone that cannot store an event neither crashes the game nor keeps the student in it', () => {
  const quiet = console.error;
  console.error = () => undefined;
  try {
    let left = 0;
    const full = () => {
      throw new Error('database or disk is full');
    };
    const run = createRun({
      module: { id: 'x', version: '1.0.0', kind: 'scene', measures: ['interests'], title: 'x', contract: CONTRACT_VERSION, Screen: () => null },
      context: { week: 1, practice: false, a11yMode: false, reducedMotion: false },
      sessionId: 's', contentVersion: 'c', sink: { add: full }, store: { load: () => null, save: full }, strict: false,
      monotonic: () => 0, wallClock: () => 0, onFinish: () => left++,
    } as unknown as Parameters<typeof createRun>[0]);
    run.start();
    run.host.save({ a: 1 });
    run.abandon();
    assert.equal(left, 1);
    assert.equal(run.log.dropped.length, 2); // run_start and quit are counted, not silently lost
  } finally {
    console.error = quiet;
  }
});

test('Naya Shehar keeps its saved action when the hand-over to the app fails', () => {
  const quiet = console.error;
  console.error = () => undefined;
  try {
    const rows = new Map<string, unknown>();
    const kv = {
      get: (k: string) => rows.get(k) ?? null, set: (k: string, v: unknown) => void rows.set(k, v), keys: () => [...rows.keys()],
      remove: (k: string) => void rows.delete(k), setMany: (e: [string, unknown][]) => e.forEach(([k, v]) => rows.set(k, v)),
    } as unknown as LocalKv;
    const store = sheharStore(kv, 'p:', () => {
      throw new Error('outbox');
    });
    store.commit({ town: 1 }, [{} as never]);
    assert.equal(store.getKV('town'), 1);
  } finally {
    console.error = quiet;
  }
});

test('a partial or damaged Naya Shehar save opens with every part the game reads', () => {
  const base = newSave();
  assert.deepEqual(fitSave({}), base);
  const s = fitSave({ town: { grant: 300 }, stairs: null, schedule: { completedAt: null }, history: 'x', session: { week: 9 }, settings: [] });
  assert.equal(s.town.grant, 300);
  assert.deepEqual(s.town.progress, base.town.progress);
  assert.deepEqual(s.stairs, base.stairs);
  assert.deepEqual(s.schedule, base.schedule);
  assert.equal(s.session, null);
  assert.deepEqual(s.history, []);
});

test('a Naya Shehar place past the end of its week still has a step to show', () => {
  const store = new SheharMemory();
  store.commit({ session: { week: 1, sessionId: 'S', stepIndex: 999, measured: true, ranked: null } });
  assert.ok(new GameEngine(store, () => 1_800_000_000_000).currentStep());
});

test('a damaged Valley record is skipped, and a damaged journey counts as none', async () => {
  const rows: Record<string, string> = {
    've:s:journey': '{"completed":', 've:s:meta': '"x"', 've:prefs:p': '{', 've:s:evt:000000': '{"e":{"seq":0},"sent":false}', 've:s:evt:000001': '{"e"',
  };
  const store = new EventStore({
    getItem: async (k: string) => rows[k] ?? null, getAllKeys: async () => Object.keys(rows),
    multiGet: async (ks: readonly string[]) => ks.map((k) => [k, rows[k] ?? null] as const),
    multiSet: async () => undefined, multiRemove: async () => undefined,
  } as never);
  assert.equal(await store.loadJourney('s'), null);
  assert.equal(await store.loadMeta('s'), null);
  assert.equal(await store.getPrefs('p'), null);
  assert.equal((await store.loadEvents('s')).length, 1);
});

test('damaged week progress still gives a next step', () => {
  for (const bad of ['x', [], {}, { completedWeeks: 'x', doneSteps: 5, skipped: {} }]) {
    assert.ok(currentStep(GAME_PLAN, fitProgress(GAME_PLAN, bad as unknown as Progress)));
  }
});
