/// <reference types="node" />
// Run with `pnpm test`. The active week plan with Valley Explorer and Apna Mela.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GAME_PLAN } from './gamePlan.ts';
import { SAMPLE_PLAN } from './samplePlan.ts';
import { planProblems, resultsUnlocked, fitProgress } from './weekLoop.ts';

const KNOWN = new Set(['ink-story', 'valley-explorer', 'apna-mela']);

test('the plan is valid and uses only registered modules', () => {
  assert.deepEqual(planProblems(GAME_PLAN, KNOWN), []);
});

test('the prologue is exactly the one it was before', () => {
  assert.deepEqual(GAME_PLAN.weeks[0], SAMPLE_PLAN.weeks[0]);
});

test('weeks 1-4 each play Valley Explorer then Apna Mela, scored', () => {
  const scored = GAME_PLAN.weeks.slice(1);
  assert.deepEqual(scored.map((w) => w.week), [1, 2, 3, 4]);
  for (const w of scored) {
    assert.equal(w.practice, false);
    assert.deepEqual(w.steps.map((s) => s.module), ['valley-explorer', 'apna-mela']);
  }
});

test('Valley stops grow to the whole journey, Mela days to day 5, in order', () => {
  const valley = GAME_PLAN.weeks.slice(1).map((w) => w.steps[0].params ?? {});
  assert.deepEqual(valley.slice(0, 3).map((p) => p.stopAfterLevel), [3, 5, 7]);
  assert.equal(valley[3].untilReflection, true);
  assert.equal(valley[3].stopAfterLevel, undefined);
  const days = GAME_PLAN.weeks.slice(1).map((w) => w.steps[1].params?.untilDay);
  assert.deepEqual(days, [1, 3, 4, 5]);
});

test('results unlock only after all four scored weeks', () => {
  const p = fitProgress(GAME_PLAN, null);
  assert.equal(resultsUnlocked(GAME_PLAN, p), false);
});
