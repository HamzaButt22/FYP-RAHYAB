/// <reference types="node" />
// Run with `pnpm test`. The provisional on-device result (FR-49): the TypeScript scorer must rank like the
// Python one. golden.json is written by backend/scoring/tools/golden_profiles.py (200 synthetic students).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { canonicalPair, isRiasec } from '../game/picks.ts';
import { InsufficientEvidence, recommend, scoreAbilities, type Answer, type ScoringData, type StreamsData } from './scorer.ts';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const STREAMS: StreamsData = read('../library/streams.json');
const SCORING: ScoringData = read('./scoring.json');

type Case = {
  choices: [string, string][];
  puzzles: Answer[];
  context: { grade: number; board: string | null; current_group: string | null; weeks_played: number; marks: Record<string, number> | null; situation: string | null };
  expected: { ability: Record<string, number>; insufficient?: string; mode?: string; confidence?: string; ranked?: ({ fit: number } & Record<string, unknown>)[] };
};
const golden = read('./golden.json') as {
  meta: { streams: string; scoring: string };
  cases: Case[];
};

function choicesOf(raw: [string, string][]) {
  return raw.flatMap(([pair, picked]) => {
    const [a, b] = pair.split('-');
    const canonical = isRiasec(a) && isRiasec(b) ? canonicalPair(a, b) : null;
    return canonical && isRiasec(picked) ? [{ pair: canonical, picked }] : [];
  });
}

test('TC-SCORE-02 the golden profiles were made from the frameworks the app carries', () => {
  assert.equal(golden.meta.streams, STREAMS.version);
  assert.equal(golden.meta.scoring, SCORING.version);
  assert.equal(golden.cases.length, 200);
});

test('TC-SCORE-02 TypeScript and Python give the same top 3, bands, reasons, doors and Plan B (T-PAR-03)', () => {
  for (const [i, c] of golden.cases.entries()) {
    const ability = scoreAbilities(c.puzzles);
    assert.deepEqual(ability, c.expected.ability, `case ${i}: ability`);
    let got;
    try {
      got = recommend(choicesOf(c.choices), c.context, ability, STREAMS, SCORING);
    } catch (e) {
      if (!(e instanceof InsufficientEvidence)) throw e;
      assert.equal(e.reason, c.expected.insufficient, `case ${i}: need more play`);
      continue;
    }
    assert.equal(c.expected.insufficient, undefined, `case ${i}: Python said ${c.expected.insufficient}`);
    assert.equal(got.mode, c.expected.mode, `case ${i}: mode`);
    assert.equal(got.confidence, c.expected.confidence, `case ${i}: confidence`);
    const want = c.expected.ranked ?? [];
    assert.deepEqual(
      got.ranked.map(({ fit: _, ...card }) => card),
      want.map(({ fit: _, ...card }) => card),
      `case ${i}: cards`
    );
    got.ranked.forEach((card, k) => assert.ok(Math.abs(card.fit - want[k].fit) <= 1e-4, `case ${i}: fit ${k}`));
  }
});
