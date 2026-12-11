import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { checkTopics, labsForPaths, topicsForPath, type TopicMap } from './topics.ts';

const here = (p: string) => new URL(p, import.meta.url);
const read = (p: URL) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const en = JSON.parse(read(here('../i18n/locales/en.json')));
const MAP = JSON.parse(read(here('./concepts.json'))) as TopicMap;
const PACKS = ['pre_medical', 'pre_engineering'].map((g) => JSON.parse(read(here(`../checks/packs/${g}.json`))));
const CHECK_TOPICS = checkTopics(PACKS);

test('TC-TOPIC-01 the bundled topic map and check packs match design/game/frameworks', () => {
  const fw = '../../../../design/game/frameworks/';
  assert.equal(read(here('./concepts.json')), read(here(`${fw}concepts.json`)), 'run pnpm streams');
  for (const g of ['pre_medical', 'pre_engineering']) {
    assert.equal(read(here(`../checks/packs/${g}.json`)), read(here(`${fw}checks/${g}.json`)), g);
  }
});

test('TC-TOPIC-02 a path page lists its own topics, and the quiz topics are marked', () => {
  const med = topicsForPath(MAP, 'pre_medical').map((t) => t.id);
  assert.ok(med.includes('cells') && med.includes('rates_equilibrium'));
  assert.ok(!med.includes('programming'));
  assert.deepEqual(topicsForPath(MAP, 'nope'), []);
  for (const id of ['cells', 'biomolecules', 'enzymes', 'inheritance', 'forces_motion', 'waves_oscillations', 'heat_thermodynamics', 'electric_fields']) {
    assert.ok(CHECK_TOPICS.has(id), id);
  }
  assert.ok(!CHECK_TOPICS.has('programming'));
});

test('TC-TOPIC-03 labs that fit a student\'s paths come first, once each', () => {
  assert.deepEqual(labsForPaths(MAP, ['ics']), ['circuits', 'algebraScale', 'logicGrid', 'bugHunter']);
  const both = labsForPaths(MAP, ['ics', 'pre_engineering']);
  assert.equal(new Set(both).size, both.length);
  assert.deepEqual(labsForPaths(MAP, []), []);
});

test('TC-TOPIC-04 every topic label and the check-yourself text exist', () => {
  for (const k of ['learnTitle', 'practise', 'checkYourself', 'notChecked']) assert.equal(typeof en.topics?.[k], 'string', k);
  assert.ok(MAP.topics.every((t) => t.title && t.summary));
});
