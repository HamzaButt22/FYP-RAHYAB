import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BLUEPRINT_PRESETS,
  INITIAL_COOP_PROGRESS,
  applyLevelClear,
  badgeTier,
  createInitialGrowth,
  isLevelOpen,
  parseSavedState,
  radarBand,
  recommendedLabIds,
} from './progression.ts';

test('blueprint presets include distinct top streams and recommended labs', () => {
  assert.equal(BLUEPRINT_PRESETS.length, 3);
  const eng = BLUEPRINT_PRESETS.find((p) => p.id === 'eng_ics');
  assert.ok(eng);
  const recs = recommendedLabIds(eng);
  assert.ok(recs.includes('solar'));
  assert.ok(recs.includes('bugHunter'));
});

const clear = (levelIndex: number, levelCount = 3) =>
  ({ labId: 'solar', levelIndex, levelCount, gains: { concepts: 4 }, townUpgrade: 'solar_grid' }) as const;

test('first clear of a level grows the radar, unlocks the town upgrade and adds to the class quest', () => {
  const start = createInitialGrowth(BLUEPRINT_PRESETS[0]);
  const s = applyLevelClear(start, clear(0));
  assert.equal(s.radar.concepts, start.radar.concepts + 4);
  assert.deepEqual(s.completedLevels.solar, [0]);
  assert.ok(s.townUpgrades.includes('solar_grid'));
  assert.equal(s.coopCount, INITIAL_COOP_PROGRESS + 1);
  assert.ok(!s.completedLabs.includes('solar'), 'lab is not complete until every level is cleared');
});

test('replaying a cleared level changes nothing, and clearing all levels completes the lab', () => {
  let s = createInitialGrowth(BLUEPRINT_PRESETS[0]);
  s = applyLevelClear(s, clear(0));
  assert.equal(applyLevelClear(s, clear(0)), s);
  s = applyLevelClear(applyLevelClear(s, clear(2)), clear(1));
  assert.deepEqual(s.completedLevels.solar, [0, 1, 2]);
  assert.ok(s.completedLabs.includes('solar'));
  assert.equal(s.townUpgrades.filter((u) => u === 'solar_grid').length, 1);
});

test('radar caps at 100', () => {
  let s = createInitialGrowth(BLUEPRINT_PRESETS[1]);
  for (let i = 0; i < 30; i++) {
    s = applyLevelClear(s, { ...clear(i, 40), gains: { readiness: 20 } });
  }
  assert.equal(s.radar.readiness, 100);
});

test('levels open one after another; badges and bands are words', () => {
  assert.ok(isLevelOpen([], 0));
  assert.ok(!isLevelOpen([], 1));
  assert.ok(isLevelOpen([0], 1));
  assert.ok(!isLevelOpen([0], 2));
  assert.deepEqual([0, 1, 3, 6].map((n) => badgeTier(n, 6)), ['none', 'starter', 'skilled', 'master']);
  assert.deepEqual([10, 45, 65, 95].map(radarBand), ['starting', 'growing', 'steady', 'strong']);
});

test('saved state survives a round trip, and bad saves are dropped safely', () => {
  let growth = createInitialGrowth(BLUEPRINT_PRESETS[2]);
  growth = applyLevelClear(growth, clear(0));
  const raw = JSON.stringify({ version: 1, growth, hapticsOn: false });
  assert.deepEqual(parseSavedState(raw), { version: 1, growth, hapticsOn: false });

  assert.equal(parseSavedState(null), null);
  assert.equal(parseSavedState('{not json'), null);
  assert.equal(parseSavedState(JSON.stringify({ version: 2, growth })), null);
  assert.equal(parseSavedState(JSON.stringify({ version: 1, growth: { ...growth, presetId: 'nobody' } })), null);

  const messy = parseSavedState(
    JSON.stringify({
      version: 1,
      growth: { ...growth, radar: { logic: 999, spatial: 'x' }, completedLabs: ['solar', 'hack'], completedLevels: { solar: [0, -1, 'a'] } },
    }),
  );
  assert.ok(messy);
  assert.equal(messy.growth.radar.logic, 100);
  assert.equal(messy.growth.radar.spatial, BLUEPRINT_PRESETS[2].baselineRadar.spatial);
  assert.deepEqual(messy.growth.completedLabs, ['solar']);
  assert.deepEqual(messy.growth.completedLevels.solar, [0]);
  assert.equal(messy.hapticsOn, true);
});
