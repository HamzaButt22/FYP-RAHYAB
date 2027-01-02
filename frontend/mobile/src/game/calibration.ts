// The input baseline block (FR-21): 20 seconds of steady tapping before the first task of each sitting. It
// measures the phone and the student's tapping together. It is used only to flag implausible timing and to
// normalise research-only timing features; it is never used to score abilities (reaction time is never scored,
// SRS §12.6 M2). If fewer than 7 gaps are valid, the sitting is `calibrated: false` and tasks are still scored
// on accuracy. Pure, tested with `pnpm test` (calibration.test.ts).

import type { Construct } from './contract.ts';

export const BLOCK_MS = 20_000;
export const MIN_VALID = 7;
const MIN_GAP_MS = 80;
const MAX_GAP_MS = 4_000;
const SLOW_FRAME_MS = 34; // two missed frames at 60 Hz

export type Baseline = {
  calibrated: boolean;
  taps: number;
  valid: number;
  median_ms: number | null;
  frame_median_ms: number | null;
  slow_frames: number;
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** `tapTimes`: when each tap landed (ms, monotonic). `frameGaps`: time between drawn frames during the block. */
export function summarise(tapTimes: number[], frameGaps: number[]): Baseline {
  const gaps = tapTimes.slice(1).map((t, i) => t - tapTimes[i]);
  const valid = gaps.filter((g) => g >= MIN_GAP_MS && g <= MAX_GAP_MS);
  return {
    calibrated: valid.length >= MIN_VALID,
    taps: tapTimes.length,
    valid: valid.length,
    median_ms: round1(median(valid)),
    frame_median_ms: round1(median(frameGaps)),
    slow_frames: frameGaps.filter((g) => g > SLOW_FRAME_MS).length,
  };
}

/**
 * Before the first module with tasks in a sitting (one app launch, the envelope's session_id). A game with a
 * saved place opens exactly there (FR-117): its warm-up waits for the next fresh start. Nothing is scored from it.
 */
export function needsCalibration(
  module: { measures: readonly Construct[] },
  doneThisSitting: boolean,
  resuming = false,
): boolean {
  return !doneThisSitting && !resuming && module.measures.some((m) => m.startsWith('aptitude:'));
}
