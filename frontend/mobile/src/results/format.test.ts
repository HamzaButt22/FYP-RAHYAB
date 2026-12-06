/// <reference types="node" />
// Run with `pnpm test`. Wording the server's result codes, and the result states.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  bandDots,
  doorPhrases,
  reasonPhrase,
  stateFromProblem,
  whyFor,
  type Door,
  type Evidence,
} from './format.ts';

const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8'));

function has(dict: Record<string, unknown>, key: string): boolean {
  let node: unknown = dict;
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'string';
}

test('reasons become translation keys with their lists', () => {
  assert.deepEqual(reasonPhrase({ code: 'interest_match', types: ['I', 'R'] }), {
    key: 'results.reason.interest_match',
    lists: { types: ['results.type.I', 'results.type.R'] },
  });
  assert.equal(reasonPhrase({ code: 'from_a_newer_server' } as never), null);
});

test('TC-SCORE-16 puzzles that went well are named; TC-SCORE-17 marks get their own reason', () => {
  assert.deepEqual(reasonPhrase({ code: 'ability_support', families: ['spatial', 'numerical'] }), {
    key: 'results.reason.ability_support',
    lists: { families: ['results.family.spatial', 'results.family.numerical'] },
  });
  assert.equal(reasonPhrase({ code: 'ability_support' }), null); // never a vague claim without the puzzles
  assert.equal(reasonPhrase({ code: 'ability_support', families: ['juggling'] as never }), null);
  assert.deepEqual(reasonPhrase({ code: 'marks_support' }), { key: 'results.reason.marks_support', lists: {} });
});

test('TC-SHARE-13 a door in a reason is a path id, named from streams.json like the parent page', () => {
  assert.deepEqual(reasonPhrase({ code: 'keeps_doors_open', doors: ['medicine', 'engineering'] }), {
    key: 'results.reason.keeps_doors_open',
    lists: {},
    paths: { doors: ['medicine', 'engineering'] },
  });
});

test('doors say their state, then the board check, note and route', () => {
  const door: Door = {
    to: 'medicine', label_key: 'door.medicine', state: 'extra_step', gates: ['x'], verification: 'unverified',
    sources: [], check_with_board: true, route: 'switch_group_window', note: 'needs_biology_at_matric',
  };
  assert.deepEqual(doorPhrases(door).map((p) => p.key), [
    'results.doorState.extra_step', 'results.checkWithBoard', 'results.doorNote.needs_biology_at_matric',
    'results.route.switch_group_window',
  ]);
});

test('every key the result screen can show exists in en.json', () => {
  const keys = [
    'results.title', 'results.provisional', 'results.planB', 'results.why', 'results.hideWhy', 'results.basedOn',
    'results.confidenceLabel', 'results.sources', 'results.doorsTitle', 'results.retry', 'results.loading',
    'results.state.more_play', 'results.state.more_play_body', 'results.state.consent', 'results.state.not_supported',
    'results.state.offline', 'results.state.signed_out', 'results.state.error', 'results.and', 'home.seePaths',
    'results.checkWithBoard',
    'results.aboutPath', 'results.whyCount', 'results.whyChoices', 'results.whyTop', 'results.whyPath',
    ...['strong', 'good', 'worth_a_look'].map((b) => `results.band.${b}`),
    ...['high', 'medium', 'low'].map((c) => `results.confidence.${c}`),
    ...['interest_match', 'ability_support', 'marks_support', 'keeps_doors_open', 'path_strength'].map(
      (r) => `results.reason.${r}`,
    ),
    ...['spatial', 'abstract', 'numerical', 'logic', 'planning', 'verbal'].map((f) => `results.family.${f}`),
    ...'RIASEC'.split('').map((t) => `results.type.${t}`),
    ...['open', 'extra_step', 'closed'].map((s) => `results.doorState.${s}`),
    'results.doorNote.needs_biology_at_matric', 'results.route.additional_subject', 'results.route.switch_group_window',
    ...['pre_medical', 'pre_engineering', 'ics', 'icom', 'fa_humanities', 'general_science', 'dae', 'tech_vocational',
      'a_level', 'nursing_diploma_early'].map((s) => `stream.${s}`),
  ];
  for (const key of keys) {
    assert.ok(has(en, key), `en.json is missing ${key}`);
  }
});

test('bands carry dots, and API problems map to states', () => {
  assert.deepEqual(['strong', 'good', 'worth_a_look'].map((b) => bandDots(b as never)), [3, 2, 1]);
  assert.deepEqual(stateFromProblem(409, 'insufficient_evidence', 'low_coverage'), {
    kind: 'more_play', reason: 'low_coverage',
  });
  assert.equal(stateFromProblem(403, 'consent_required').kind, 'consent');
  assert.equal(stateFromProblem(422, 'mode_not_supported').kind, 'not_supported');
  assert.equal(stateFromProblem(500, 'internal_error').kind, 'error');
});

test('"Why this?" gives the top interests with how often they were picked, and what the path suits', () => {
  const evidence: Evidence = {
    result_id: 'r',
    confidence: 'medium',
    evidence: {
      choices: 30, coverage: 1, weeks_played: 4, top_interest_types: ['S', 'C', 'I'],
      interest_profile: [
        { type: 'S', chosen: 9, offered: 12 }, { type: 'C', chosen: 8, offered: 12 }, { type: 'I', chosen: 7, offered: 12 },
        { type: 'R', chosen: 4, offered: 12 }, { type: 'E', chosen: 2, offered: 12 }, { type: 'A', chosen: 0, offered: 12 },
      ],
    },
    paths: [{ stream_id: 'pre_medical', contributions: [], path_types: ['I', 'S', 'R'] }],
  };
  assert.deepEqual(whyFor(evidence, 'pre_medical'), {
    counts: [
      { type: 'S', chosen: 9, offered: 12 }, { type: 'C', chosen: 8, offered: 12 }, { type: 'I', chosen: 7, offered: 12 },
    ],
    top: ['S', 'C', 'I'],
    pathTypes: ['I', 'S', 'R'],
  });
  // Results stored before the counts existed: the order only, and no path line for an unknown path.
  const old = whyFor({ ...evidence, evidence: { ...evidence.evidence, interest_profile: undefined } }, 'x');
  assert.deepEqual(old, { counts: null, top: ['S', 'C', 'I'], pathTypes: [] });
});
