import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BASELINE_RADAR,
  applyLevelClear,
  badgeTier,
  createInitialGrowth,
  isLevelOpen,
  parseSavedState,
  radarBand,
} from './progression.ts';

test('TC-LAB-02 everyone starts at the same baseline, with no sample students or class quest', () => {
  const start = createInitialGrowth();
  assert.deepEqual(start.radar, BASELINE_RADAR);
  assert.deepEqual(Object.keys(start).sort(), ['completedLabs', 'completedLevels', 'radar', 'townUpgrades']);
});

const clear = (levelIndex: number, levelCount = 3) =>
  ({ labId: 'circuits', levelIndex, levelCount, gains: { concepts: 4 }, townUpgrade: 'solar_grid' }) as const;

test('TC-LAB-02 first clear of a level grows the radar and unlocks the town upgrade', () => {
  const start = createInitialGrowth();
  const s = applyLevelClear(start, clear(0));
  assert.equal(s.radar.concepts, start.radar.concepts + 4);
  assert.deepEqual(s.completedLevels.circuits, [0]);
  assert.ok(s.townUpgrades.includes('solar_grid'));
  assert.ok(!s.completedLabs.includes('circuits'), 'lab is not complete until every level is cleared');
});

test('replaying a cleared level changes nothing, and clearing all levels completes the lab', () => {
  let s = createInitialGrowth();
  s = applyLevelClear(s, clear(0));
  assert.equal(applyLevelClear(s, clear(0)), s);
  s = applyLevelClear(applyLevelClear(s, clear(2)), clear(1));
  assert.deepEqual(s.completedLevels.circuits, [0, 1, 2]);
  assert.ok(s.completedLabs.includes('circuits'));
  assert.equal(s.townUpgrades.filter((u) => u === 'solar_grid').length, 1);
});

test('radar caps at 100', () => {
  let s = createInitialGrowth();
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
  let growth = createInitialGrowth();
  growth = applyLevelClear(growth, clear(0));
  const raw = JSON.stringify({ version: 1, growth });
  assert.deepEqual(parseSavedState(raw), { version: 1, growth });

  assert.equal(parseSavedState(null), null);
  assert.equal(parseSavedState('{not json'), null);
  assert.equal(parseSavedState(JSON.stringify({ version: 2, growth })), null);

  const messy = parseSavedState(
    JSON.stringify({
      version: 1,
      growth: { ...growth, radar: { logic: 999, spatial: 'x' }, completedLabs: ['circuits', 'hack'], completedLevels: { circuits: [0, -1, 'a'] } },
    }),
  );
  assert.ok(messy);
  assert.equal(messy.growth.radar.logic, 100);
  assert.equal(messy.growth.radar.spatial, BASELINE_RADAR.spatial);
  assert.deepEqual(messy.growth.completedLabs, ['circuits']);
  assert.deepEqual(messy.growth.completedLevels.circuits, [0]);
});
