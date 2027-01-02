/// <reference types="node" />
// Run with `pnpm test`. The stream library (FR-60, FR-65): the offline copy, levels, who a path suits,
// similar paths, where a path leads, and doors that still need checking.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  LEVELS,
  careersFor,
  cardPreview,
  decisionFor,
  doorsFor,
  findCareer,
  findPath,
  gatesFor,
  levelForGrade,
  levelsFor,
  showsFields,
  withoutFields,
  missingFacts,
  nextSteps,
  pathName,
  pathsAt,
  similarPaths,
  subjectsFor,
  testsFor,
  topTypes,
  type CareersData,
  type StreamsData,
} from './library.ts';

const source = readFileSync(new URL('../../../../design/game/frameworks/streams.json', import.meta.url), 'utf8');
const bundled = readFileSync(new URL('./streams.json', import.meta.url), 'utf8');
const data = JSON.parse(bundled) as StreamsData;
const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8'));

function has(key: string): boolean {
  let node: unknown = en;
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'string';
}

test('the app carries an up-to-date copy of streams.json (run `pnpm streams` after changing it)', () => {
  assert.equal(bundled, source);
});

test('TC-SHARE-13 the app names every path exactly as the parent page does (streams.json name)', () => {
  // backend/api/src/rahyaab_api/routers/parent.py path_names(): {id: name} over every level's paths
  const names: Record<string, string> = {};
  for (const level of Object.values(JSON.parse(source).by_class) as { paths: { id: string; name: string }[] }[]) {
    for (const p of level.paths) names[p.id] = p.name;
  }
  assert.ok(Object.keys(names).length > 20);
  for (const [id, name] of Object.entries(names)) assert.equal(pathName(data, id), name, id);
  assert.equal(pathName(data, 'nursing_diploma_early'), names.nursing_diploma_early);
  assert.equal(pathName(data, 'from_a_newer_server'), null);
});

test('each class opens on the choice it makes next', () => {
  assert.equal(levelForGrade(8), '8');
  assert.equal(levelForGrade(9), '9-10');
  assert.equal(levelForGrade(10), '9-10');
  assert.equal(levelForGrade(11), '9-10'); // class 12 is the last stage: no fields after it
  assert.equal(levelForGrade(null), '9-10');
  assert.equal(pathsAt(data, '8').length, 10); // 9 Matric groups (5 on some boards only) and O Level (library only)
  assert.ok(LEVELS.every((l) => pathsAt(data, l).length > 0));
});

test('a path suits its strongest interest types, and similar paths are other paths at the same level', () => {
  const premed = findPath(data, 'pre_medical');
  assert.equal(premed?.level, '9-10');
  assert.deepEqual(topTypes(premed!.path), ['I', 'S', 'R']);
  const similar = similarPaths(data, 'pre_medical');
  assert.equal(similar.length, 2);
  for (const p of similar) {
    assert.notEqual(p.id, 'pre_medical');
    assert.equal(findPath(data, p.id)?.level, '9-10');
  }
  assert.deepEqual(similarPaths(data, 'nope'), []);
});

test('where a path leads: named paths, or fixed steps with an English label', () => {
  const bio = findPath(data, 'matric_science_bio')!.path;
  assert.deepEqual(nextSteps(data, bio).map((s) => (s.kind === 'path' ? s.name : s.key))[0], 'FSc Pre-Medical');
  for (const level of LEVELS) {
    for (const p of pathsAt(data, level)) {
      for (const step of nextSteps(data, p)) {
        if (step.kind === 'step') assert.ok(has(step.key), `en.json is missing ${step.key} (from ${p.id})`);
      }
    }
  }
});

test('doors carry their state, and a door resting only on unverified rules says to check', () => {
  const doors = doorsFor(data, 'pre_engineering');
  assert.deepEqual(
    doors.map((d) => [d.to, d.state, d.checkWithSchool]),
    [['engineering', 'open', false], ['medicine', 'closed', false]],
  );
  assert.equal(doorsFor(data, 'a_level')[0].checkWithSchool, false); // IBCC equivalence read on ibcc.edu.pk (v1.5.0)
  assert.deepEqual(doorsFor(data, 'general_science'), []);
});

test('TC-SHARE-13 every door is a path with a name, so the phone and the parent page name it the same', () => {
  for (const d of Object.keys(data.doors.by_path).flatMap((id) => doorsFor(data, id))) {
    assert.equal(d.name, pathName(data, d.to), d.to);
    assert.ok(d.name, `door ${d.to} is not a path in streams.json`);
  }
  assert.equal(doorsFor(data, 'pre_engineering')[0].name, findPath(data, 'engineering')!.path.name);
});

test('every label the library screens show exists in en.json', () => {
  const keys = [
    'library.title', 'library.help', 'library.suits', 'library.tests', 'library.checkBadge', 'library.whoTitle',
    'library.needsTitle', 'library.testsTitle', 'library.leadsTitle', 'library.examplesTitle', 'library.durationTitle',
    'library.notesTitle', 'library.similarTitle', 'library.verify', 'library.missing', 'library.source',
    'library.subjectsTitle', 'library.costTitle', 'library.costPerYear', 'library.costTotal', 'library.costNote',
    ...['subjects', 'duration', 'cost'].map((f) => `library.facts.${f}`),
    'library.notFound', 'results.checkWithBoard', 'library.suitsMirror', 'library.checked', 'library.askAbout',
    'library.askWho', 'library.testRunBy', 'library.openPath',
    ...LEVELS.map((l) => `library.levels.${l}`),
    ...LEVELS.map((l) => `library.levelHints.${l}`),
    ...['open', 'extra_step', 'closed'].map((s) => `results.doorState.${s}`),
  ];
  for (const key of keys) assert.ok(has(key), `en.json is missing ${key}`);
});

test('the page names only the FR-60 facts that are still missing from the data', () => {
  const vocational = findPath(data, 'tech_vocational')!.path; // has a duration, no subjects or cost yet
  assert.deepEqual(missingFacts(vocational), ['subjects', 'cost']);
  assert.deepEqual(
    missingFacts({
      ...vocational,
      subjects_by_board: { FBISE: { subjects: ['Physics'], source_url: 'https://x', last_verified: '2026-11-17' } },
      cost_estimate: { min_pkr: 1, max_pkr: 2, per: 'year', source_url: 'https://x', last_verified: '2026-11-17' },
    }),
    [],
  );
});

test('O Level is in Explore after class 8 but has no interest profile, so it is never compared or scored', () => {
  const o = findPath(data, 'o_level');
  assert.equal(o?.level, '8');
  assert.deepEqual(topTypes(o!.path), []);
  assert.deepEqual(similarPaths(data, 'o_level'), []);
  assert.ok(similarPaths(data, 'matric_science_bio').every((p) => p.id !== 'o_level'));
  assert.ok(nextSteps(data, o!.path).some((s) => s.kind === 'path' && s.id === 'a_level'));
});

test('entry rules: the gates of every path have a date, and each one names a source or who to ask', () => {
  for (const level of LEVELS) {
    for (const p of pathsAt(data, level)) {
      for (const g of gatesFor(data, p.id)) {
        assert.ok(g.last_verified, g.id);
        assert.ok(g.verification === 'unverified' ? g.check_with : g.source_name, g.id);
      }
    }
  }
  const medicine = gatesFor(data, 'medicine').map((g) => g.id);
  assert.ok(medicine.includes('mbbs_marks'));
  assert.equal(gatesFor(data, 'armed_forces').at(-1)?.verification, 'unverified'); // verified rules come first
});

test('the Biology rule for MBBS and BDS shows only where Biology matters, not on every group', () => {
  const where = LEVELS.flatMap((l) => pathsAt(data, l))
    .filter((p) => gatesFor(data, p.id).some((g) => g.id === 'biology_for_medicine'))
    .map((p) => p.id);
  assert.deepEqual(where, ['matric_science_bio', 'pre_medical', 'a_level_medical', 'medicine']);
  // An IBCC rule for O Level students is not shown on the Matric board groups' pages.
  assert.deepEqual(gatesFor(data, 'matric_science_cs'), []);
});

test('every entry test a path lists is explained once', () => {
  for (const level of LEVELS) {
    for (const p of pathsAt(data, level)) {
      for (const t of testsFor(data, p)) assert.ok(t.info, `${p.id}: ${t.name} has no test_info`);
    }
  }
  const [mdcat] = testsFor(data, findPath(data, 'medicine')!.path);
  assert.equal(mdcat.name, 'MDCAT');
  assert.match(mdcat.info!.run_by, /PM&DC/);
});

test('TC-SCORE-18 a class 8 result card previews the Intermediate paths its Matric group leads to', () => {
  const bio = cardPreview(data, 'matric_science_bio');
  assert.ok(bio.leadsTo.includes('FSc Pre-Medical'));
  assert.deepEqual([bio.needs, bio.tests], [[], []]);
  for (const p of data.by_class['8'].paths) assert.ok(cardPreview(data, p.id).leadsTo.length > 0, p.id);
});

test('TC-SCORE-19 a class 11-12 result card shows what the field needs and its entry tests', () => {
  const medicine = cardPreview(data, 'medicine');
  assert.ok(medicine.tests.includes('MDCAT') && medicine.needs.length > 0);
  assert.deepEqual(medicine.leadsTo, []);
  // Only what the data has: a field without listed needs or tests shows none (never a guess).
  for (const p of data.by_class['11-12'].paths) assert.deepEqual(cardPreview(data, p.id).tests, p.tests ?? [], p.id);
});

test('a class 9-10 card adds nothing here: its doors already say where it leads', () => {
  assert.deepEqual(cardPreview(data, 'pre_medical'), { leadsTo: [], needs: [], tests: [] });
  assert.deepEqual(cardPreview(data, 'unknown_path'), { leadsTo: [], needs: [], tests: [] });
  for (const key of ['results.leadsTo', 'results.needs', 'results.entryTests', 'results.mode.matric', 'results.mode.inter', 'results.mode.university']) {
    assert.ok(has(key), key);
  }
});

test('TC-SCORE-20 board-only Matric groups say where they are offered, with their subjects and source', () => {
  const only = pathsAt(data, '8').filter((p) => p.boards);
  assert.deepEqual(only.map((p) => [p.id, p.boards]), [
    ['matric_tech_health', ['PUNJAB']],
    ['matric_tech_agriculture', ['PUNJAB']],
    ['matric_tech_fashion', ['PUNJAB']],
    ['matric_tech_computer', ['PUNJAB']],
    ['matric_tech_trade', ['FBISE', 'AJK']],
  ]);
  for (const p of only) {
    assert.ok(p.availability && p.verify, p.id);
    for (const b of p.boards!) assert.ok(p.subjects_by_board?.[b]?.source_url, `${p.id} ${b}`);
    assert.ok(has(`profile.group.${p.id}`), p.id);
  }
  assert.ok(has('profile.notOnYourBoard'));
});

test('the Science and Humanities groups list their subjects for each board we have read', () => {
  for (const id of ['matric_science_bio', 'matric_science_cs', 'matric_humanities']) {
    const boards = Object.keys(findPath(data, id)!.path.subjects_by_board ?? {}).sort();
    assert.deepEqual(boards, ['AJK', 'FBISE', 'KPK', 'PUNJAB', 'SINDH'], id);
  }
  assert.ok(findPath(data, 'matric_science_bio')!.path.subjects_by_board!.SINDH.subjects.includes('Biology'));
});

test("a page shows only the subjects of the student's own board, or every board when it is not known", () => {
  const cs = findPath(data, 'matric_science_cs')!.path;
  assert.deepEqual(subjectsFor(cs, 'AJK').map(([b]) => b), ['AJK']);
  assert.ok(subjectsFor(cs, 'AJK')[0][1].subjects.includes('Computer Education & IT'));
  assert.equal(subjectsFor(cs, null).length, 5);
  assert.equal(subjectsFor(cs, 'BALOCHISTAN').length, 5); // no list for that board yet: show what we have
  assert.deepEqual(subjectsFor(findPath(data, 'pre_medical')!.path, 'FBISE'), []);
});

test('TC-EDGE-13 A Level bundles are for O Level students, named for the picker, with IBCC as the source', () => {
  const bundles = pathsAt(data, '9-10').filter((p) => p.situations?.includes('o_a_level'));
  assert.deepEqual(bundles.map((p) => p.id), ['a_level_medical', 'a_level_engineering', 'a_level_computing', 'a_level_humanities']);
  for (const p of bundles) {
    assert.match(subjectsFor(p, 'FBISE')[0][1].source_url, /^https:\/\/ibcc\.edu\.pk/);
    assert.ok(has(`stream.${p.id}`), p.id); // a class 11-12 A Level student can pick it as their stream
  }
  assert.equal(decisionFor(data, 'a_level_medical'), 'alevel');
  assert.equal(decisionFor(data, 'pre_medical'), 'inter');
  assert.equal(decisionFor(data, 'matric_science_bio'), 'matric');
  assert.equal(decisionFor(data, 'medicine'), 'university');
  assert.equal(decisionFor(data, 'gone'), null);
  for (const d of ['matric', 'inter', 'university', 'alevel']) assert.ok(has(`results.mode.${d}`), d);
});

test('TC-LIB-01 career pages (FR-61): O*NET title and description, the paths that lead there, the credit, no US pay', () => {
  const careerSource = readFileSync(new URL('../../../../design/game/frameworks/careers.json', import.meta.url), 'utf8');
  const bundledCareers = readFileSync(new URL('./careers.json', import.meta.url), 'utf8');
  assert.equal(bundledCareers, careerSource, 'run `pnpm streams` after tools/careers.py');
  const careers = JSON.parse(bundledCareers) as CareersData;
  assert.match(careers.attribution, /O\*NET 31\.0 Database/);
  assert.match(careers.attribution, /CC BY 4\.0/);
  assert.match(careers.attribution, /O\*NET® is a trademark of USDOL\/ETA/);
  assert.match(careers.attribution, /has modified all or some of this information/);
  for (const c of careers.careers) {
    assert.deepEqual(Object.keys(c).sort(), ['code', 'description', 'name', 'paths', 'title', 'types']); // no wages or outlook
    // Audit 07: students see a short plain name; the O*NET title stays as the source line
    assert.ok(c.name.length <= 32 && !/[,/]|Except|Including/.test(c.name), `${c.code} name ${c.name}`);
    assert.match(c.code, /^[0-9]{2}-[0-9]{4}\.[0-9]{2}$/);
    assert.equal(c.types.length, 2);
    for (const id of c.paths) assert.ok(findPath(data, id), `${c.code} names an unknown path ${id}`);
  }
  const ics = careersFor(careers, 'ics');
  assert.ok(ics.length >= 3 && ics.every((c) => c.paths.includes('ics')));
  assert.deepEqual(ics.map((c) => c.name), [...ics.map((c) => c.name)].sort((a, b) => a.localeCompare(b)));
  assert.equal(findCareer(careers, ics[0].code)?.title, ics[0].title);
  assert.equal(findCareer(careers, '00-0000.00'), null);
  for (const key of ['library.careersTitle', 'library.openCareer', 'career.title', 'career.notFound', 'career.typesLabel', 'career.routeTitle', 'career.routeBody', 'career.license', 'career.onetTitle'])
    assert.ok(has(key), `en.json is missing ${key}`);
});

test('TC-LIB-03 a Matric student (class 9 or 10) never sees A Level bundles in "Similar paths to compare"', () => {
  const bundles = new Set(['a_level', 'a_level_medical', 'a_level_engineering', 'a_level_computing', 'a_level_humanities']);
  for (const grade of [9, 10]) {
    const matric = { grade, situation: null, current_group: 'matric_science_bio' };
    for (const id of ['pre_medical', 'pre_engineering', 'ics', 'a_level_medical']) {
      const similar = similarPaths(data, id, 2, matric);
      assert.equal(similar.length, 2, id);
      assert.ok(similar.every((p) => !bundles.has(p.id)), `${id}: ${similar.map((p) => p.id)}`);
    }
  }
  // An O Level student still compares A Level bundles; so does someone whose class is not known.
  const oLevel = { grade: 10, situation: 'o_a_level', current_group: 'o_level' };
  assert.ok(similarPaths(data, 'pre_medical', 2, oLevel).some((p) => bundles.has(p.id)));
  assert.ok(similarPaths(data, 'pre_medical').some((p) => bundles.has(p.id)));
});

test('SC-08 a class 11-12 student is not shown the fields after class 12; younger students still are', () => {
  for (const grade of [11, 12]) {
    assert.equal(showsFields(grade), false);
    assert.deepEqual(levelsFor(grade), ['8', '9-10']);
  }
  for (const grade of [8, 9, 10, null]) assert.deepEqual(levelsFor(grade), ['8', '9-10', '11-12']);
  assert.deepEqual(withoutFields(data, ['pre_medical', 'medicine', 'matric_science_bio', 'computer_science']), ['pre_medical', 'matric_science_bio']);
});
