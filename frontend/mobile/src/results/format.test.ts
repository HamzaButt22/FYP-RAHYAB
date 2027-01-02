/// <reference types="node" />
// Run with `pnpm test`. Wording the server's result codes, and the result states.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  ACADEMIC_CODES,
  CONTINUITY_CODES,
  bandDots,
  blueprintSlides,
  doorPhrases,
  fitView,
  progressPhrases,
  reasonPhrase,
  stagePhrases,
  stateFromProblem,
  whyFor,
  type CurrentFit,
  type Door,
  type Evidence,
  type Recommendation,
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

const FIT: CurrentFit = {
  current_id: 'matric_science_cs',
  fit_band: 'good',
  open_paths: [{ stream_id: 'pre_engineering', fit_band: 'good' }, { stream_id: 'ics', fit_band: 'good' }],
  closed_path_id: 'pre_medical',
  check_path_id: null,
  show_routes: 'auto',
  board: 'FBISE',
  routes: [
    { id: 'stay', label_key: 'route.stay', cost: { extra_years: 0, extra_exams: 0 }, who_decides: [], verified: false, source_url: null, last_verified: null },
    { id: 'switch_group_window', label_key: 'route.switch_group_window', cost: { extra_years: 0, extra_exams: 0 }, who_decides: ['school', 'board', 'family'], verified: true, source_url: 'https://www.fbise.edu.pk/Downloads/x.pdf', last_verified: '2026-11-17' },
    { id: 'retake_class_9', label_key: 'route.retake_class_9', cost: { extra_years: 1, extra_exams: 0 }, who_decides: ['family', 'school', 'board'], verified: false, source_url: null, last_verified: null },
    { id: 'from_a_newer_server' as never, label_key: 'x', cost: { extra_years: 0, extra_exams: 0 }, who_decides: [], verified: false, source_url: null, last_verified: null },
  ],
};

test('TC-EDGE-02 the fit check names the closed path, and every route its cost, who decides and its source', () => {
  const view = fitView(FIT);
  assert.equal(view.auto, true);
  assert.deepEqual(view.summary.map((p) => p.key), ['fit.current', 'fit.open', 'fit.closed']);
  assert.deepEqual(view.summary[2].paths, { path: ['pre_medical'] });
  assert.deepEqual(view.routes.map((r) => r.id), ['stay', 'switch_group_window', 'retake_class_9']); // unknown skipped
  const [stay, swap, retake] = view.routes.map((r) => r.phrases.map((p) => p.key));
  assert.deepEqual(stay, ['route.stay', 'fit.noCost']); // staying has nothing to check with the board
  assert.deepEqual(swap, ['route.switch_group_window', 'fit.noCost', 'fit.who', 'library.checked']);
  assert.equal(view.routes[1].phrases[3].params?.source, 'fbise.edu.pk');
  assert.deepEqual(retake, ['route.retake_class_9', 'fit.years', 'fit.who', 'results.checkWithBoard']);
});

test('TC-EDGE-01 a group that fits keeps the routes behind a button; an unverified rule says check with your school', () => {
  const view = fitView({ ...FIT, closed_path_id: null, check_path_id: 'pre_engineering', show_routes: 'on_request' });
  assert.equal(view.auto, false);
  assert.deepEqual(view.summary.map((p) => p.key), ['fit.current', 'fit.open', 'fit.check']);
});

test('every key the fit check can show exists in en.json', () => {
  const keys = [
    'fit.titleGroup', 'fit.titleStream', 'fit.current', 'fit.open', 'fit.closed', 'fit.check', 'fit.years', 'fit.exams',
    'fit.noCost', 'fit.who', 'fit.talk', 'fit.routesTitle', 'fit.seeRoutes', 'fit.hideRoutes', 'library.checked',
    ...['family', 'school', 'board', 'college'].map((w) => `fit.decider.${w}`),
    ...['stay', 'switch_group_window', 'retake_class_9', 'additional_subject', 'switch_stream_window', 'alternative_route']
      .map((r) => `route.${r}`),
  ];
  for (const key of keys) assert.ok(has(en, key), `en.json is missing ${key}`);
});

test('TC-SCORE-22 the Blueprint opens with 5 slides: weeks used, who you are becoming, paths, Plan B, next', () => {
  const card = (id: string, planB: string[]) => ({ stream_id: id, fit_band: 'good' as const, reasons: [], doors: [], plan_b: planB });
  const result: Recommendation = {
    id: 'r1',
    mode: 'inter',
    provisional: true,
    confidence: 'medium',
    ranked: [card('ics', ['fa_it', 'pre_eng']), card('pre_eng', ['ics', 'dae']), card('icom', ['dae'])],
    weeks_played: 4,
    top_interests: ['I', 'R'],
    values: ['independence'],
    created_at: '2026-12-06T00:00:00Z',
  };
  const slides = blueprintSlides(result);
  assert.deepEqual(
    slides.map((s) => s.kind),
    ['intro', 'who', 'paths', 'plan_b', 'courses', 'next']
  );
  assert.deepEqual(slides[0], { kind: 'intro', weeks: 4, confidence: 'medium' });
  assert.deepEqual(slides[1], { kind: 'who', types: ['I', 'R'], values: ['independence'] }); // FR-92: in words
  assert.deepEqual(slides[3], { kind: 'plan_b', ids: ['fa_it', 'dae'] }); // not a path already in the top 3
  // An older result without the interest order skips that slide rather than guessing.
  const older = blueprintSlides({ ...result, top_interests: undefined, weeks_played: undefined });
  assert.deepEqual(older.map((s) => s.kind), ['intro', 'paths', 'plan_b', 'courses', 'next']);
  // FR-110: courses for the ranked paths, best first (ranked on the phone when the slide shows).
  assert.deepEqual(slides[4], { kind: 'courses', paths: result.ranked.map((c) => c.stream_id) });
  assert.equal(older[0].kind === 'intro' && older[0].weeks, null);
  for (const key of [
    'results.blueprint.label',
    'results.blueprint.progress',
    'results.blueprint.intro',
    'results.blueprint.weeks',
    'results.blueprint.sure',
    'results.blueprint.whoTitle',
    'results.blueprint.whoBody',
    'results.blueprint.pathsTitle',
    'results.blueprint.planBTitle',
    'results.blueprint.planBBody',
    'results.blueprint.nextTitle',
    'results.blueprint.coursesTitle',
    'results.blueprint.coursesBody',
    'results.blueprint.nextBody',
    'results.blueprint.disclaimer',
    'results.blueprint.next',
    'results.blueprint.back',
    'results.blueprint.skip',
    'results.blueprint.report',
    ...['R', 'I', 'A', 'S', 'E', 'C'].map((t) => `results.archetype.${t}`),
    'results.valuesLine',
    ...['achievement', 'independence', 'recognition', 'relationships', 'support', 'working_conditions'].map((v) => `results.value.${v}`),
  ])
    assert.ok(has(en, key), `en.json is missing ${key}`);
});

test('a class stage is worded from its codes: every code has a line, and a newer one is skipped', () => {
  const keys = [
    ...ACADEMIC_CODES.map((c) => `stage.academic.${c}`),
    ...CONTINUITY_CODES.map((c) => `stage.continuity.${c}`),
    ...['explore', 'subjects', 'stream', 'continue', 'summary'].flatMap((s) => [`stage.title.${s}`, `stage.related.${s}`]),
    ...['studied', 'suggested', 'chosen', 'unknown', 'new', 'title'].map((k) => `stage.progress.${k}`),
    ...['board', 'current_group', 'previous_group', 'body', 'action'].map((k) => `stage.missing.${k}`),
    ...['courses', 'alternatives', 'subjects', 'toTry', 'joins', 'whyArea', 'later', 'noCourse'].map((k) => `stage.${k}`),
    ...['level.beginner', 'level.intermediate', 'reason.interest_match', 'reason.path_strength'].map((k) => `stage.${k}`),
  ];
  for (const key of keys) assert.ok(has(en, key), `en.json is missing ${key}`);
  // The family report words the same codes (guidance.py): no code on one side only.
  const family = readFileSync(new URL('../../../../backend/api/src/rahyaab_api/guidance.py', import.meta.url), 'utf8');
  for (const code of [...ACADEMIC_CODES, ...CONTINUITY_CODES]) assert.ok(family.includes(`"${code}": "`), `guidance.py is missing ${code}`);
  assert.deepEqual(
    stagePhrases({ academic: { state: 'change_needed', code: 'entry_met' }, continuity: { code: 'stream_change', verified: false } }).map((p) => p.key),
    ['stage.academic.entry_met', 'stage.continuity.stream_change'],
  );
  assert.deepEqual(stagePhrases({ academic: { state: 'open', code: 'newer' }, continuity: { code: 'no_change', verified: true } }), []);
  assert.deepEqual(stagePhrases({}), []); // a result from before the stages
  assert.equal(reasonPhrase({ code: 'interest_match', types: ['I'] }, 'area')?.key, 'stage.reason.interest_match');
});

test('SC-11 what was suggested is never said to be what the student chose', () => {
  const base = { from_grade: 10, previous_group: null, suggested: ['ics'], match: 'unknown' as const, interests_before: [], interests_new: [] };
  assert.deepEqual(progressPhrases({ ...base, chosen: null }).map((p) => p.key), ['stage.progress.suggested', 'stage.progress.unknown']);
  assert.deepEqual(progressPhrases({ ...base, chosen: 'pre_medical' })[1], { key: 'stage.progress.chosen', paths: { path: ['pre_medical'] } });
});

test('SC-08 nothing the class 12 screen says is about a degree, a university or an admission', () => {
  const { areas, bridges, topics } = JSON.parse(readFileSync(new URL('./stages.json', import.meta.url), 'utf8'));
  const words = JSON.stringify([en.stage, areas, bridges, topics]); // everything shown; not the file's own note
  assert.doesNotMatch(words, /universit|degree|admission|merit|mdcat|ecat|entry.?test/i);
});
