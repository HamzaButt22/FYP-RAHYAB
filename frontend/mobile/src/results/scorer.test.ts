/// <reference types="node" />
// Run with `pnpm test`. The provisional on-device result (FR-49): the TypeScript scorer must rank like the
// Python one. golden.json is written by backend/scoring/tools/golden_profiles.py (200 synthetic students).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { canonicalPair, isRiasec } from '../game/picks.ts';
import type { CoursesData } from '../library/courses.ts';
import { guide, type StagesData } from './stages.ts';
import { InsufficientEvidence, planB, scoreAbilities, type Answer, type ScoringData, type StreamsData } from './scorer.ts';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const STREAMS: StreamsData = read('../library/streams.json');
const SCORING: ScoringData = read('./scoring.json');
const STAGES: StagesData = read('./stages.json');
const COURSES: CoursesData = read('../library/courses.json');

type Case = {
  choices: [string, string][];
  puzzles: Answer[];
  previous_group: string | null;
  context: { grade: number; board: string | null; current_group: string | null; weeks_played: number; marks: Record<string, number> | null; situation: string | null };
  expected: { ability: Record<string, number>; insufficient?: string; mode?: string; confidence?: string; ranked?: ({ fit: number } & Record<string, unknown>)[]; guidance?: unknown };
};
const golden = read('./golden.json') as {
  meta: { streams: string; scoring: string; stages: string; courses: string };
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
  assert.equal(golden.meta.stages, STAGES.version);
  assert.equal(golden.meta.courses, COURSES.version);
  assert.equal(golden.cases.length, 200);
});

test('TC-SCORE-02 TypeScript and Python give the same cards, related interests, courses and other directions (T-PAR-03)', () => {
  for (const [i, c] of golden.cases.entries()) {
    const ability = scoreAbilities(c.puzzles);
    assert.deepEqual(ability, c.expected.ability, `case ${i}: ability`);
    let got;
    try {
      got = guide(choicesOf(c.choices), c.context, ability, STREAMS, SCORING, STAGES, COURSES, c.previous_group);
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
    assert.deepEqual(got.guidance, c.expected.guidance, `case ${i}: guidance`);
    got.ranked.forEach((card, k) => assert.ok(Math.abs(card.fit - want[k].fit) <= 1e-4, `case ${i}: fit ${k}`));
  }
});

// TC-SCORE-27: like recommend.py, a DAE or B.Tech is never the Plan B of a medical or allied health path.
const profilesAt = (group: string) => new Map(STREAMS.by_class[group].paths.map((p) => [p.id, p.riasec]));
for (const [id, group, eng, preferred] of [
  ['pre_medical', '9-10', 'dae', ['nursing_diploma_early', 'general_science', 'a_level_medical']],
  ['nursing_diploma_early', '9-10', 'dae', ['pre_medical', 'general_science']],
  ['medicine', '11-12', 'engineering_technology', ['nursing_allied', 'pharmacy', 'natural_sciences']],
  ['nursing_allied', '11-12', 'engineering_technology', ['medicine', 'pharmacy', 'natural_sciences']],
] as const) {
  test(`TC-SCORE-27 Plan B of ${id} is a health route, never ${eng}`, () => {
    const profiles = profilesAt(group);
    const rest = [...profiles.keys()].filter((p) => p !== id && p !== eng);
    const ranked = [id, rest[0], rest[1], eng, ...rest.slice(2)];
    const [b] = planB(id, ranked.slice(0, 3), ranked, profiles);
    assert.ok(b !== 'dae' && b !== 'engineering_technology');
    assert.ok((preferred as readonly string[]).includes(b), b);
  });
}

test('TC-SCORE-27 a Pre-Medical student never gets an engineering Plan B', () => {
  const profiles = profilesAt('11-12');
  const first = ['engineering', 'computer_science', 'natural_sciences', 'engineering_technology'];
  const ranked = [...first, ...[...profiles.keys()].filter((p) => !first.includes(p))];
  const [b] = planB('engineering', ranked.slice(0, 3), ranked, profiles, 'pre_medical');
  assert.notEqual(b, 'engineering_technology');
});
