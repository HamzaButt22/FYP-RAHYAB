/// <reference types="node" />
// Run with `pnpm test`. The input baseline block (FR-21, TC-GAME-07): what is measured and when it runs.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BLOCK_MS, MIN_VALID, needsCalibration, summarise } from './calibration.ts';

test('TC-GAME-07 seven valid tap gaps (80 to 4,000 ms) calibrate the sitting', () => {
  const taps = [0, 400, 800, 1250, 1650, 2050, 2500, 2900]; // 7 gaps of 400-450 ms
  const s = summarise(taps, [16, 17, 16, 33, 50, 16]);
  assert.equal(s.calibrated, true);
  assert.equal(s.valid, 7);
  assert.equal(s.taps, 8);
  assert.equal(s.median_ms, 400);
  assert.equal(s.frame_median_ms, 16.5);
  assert.equal(s.slow_frames, 1); // frames over 34 ms (two missed frames at 60 Hz)
});

test('TC-GAME-07 too few valid gaps leave calibrated=false, and gaps out of range are not counted', () => {
  const s = summarise([0, 50, 100, 5000, 5400, 5800], []); // 50 and 4900 ms are out of range
  assert.equal(s.calibrated, false);
  assert.equal(s.valid, 2);
  assert.equal(s.median_ms, 400);
  assert.equal(s.frame_median_ms, null);
  assert.equal(summarise([], []).median_ms, null);
  assert.ok(MIN_VALID === 7 && BLOCK_MS === 20_000);
});

test('FR-21 the block runs once per sitting, before the first module with tasks', () => {
  const puzzles = { measures: ['interests', 'aptitude:SPA'] } as const;
  const story = { measures: ['interests'] } as const;
  assert.equal(needsCalibration(puzzles, false), true);
  assert.equal(needsCalibration(puzzles, true), false); // already done this sitting
  assert.equal(needsCalibration(story, false), false);
  assert.equal(needsCalibration(puzzles, false, true), false); // TC-PROG-23: Resume opens the saved place at once
});
