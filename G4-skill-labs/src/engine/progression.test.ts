import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BLUEPRINT_PRESETS,
  INITIAL_COOP_PROGRESS,
  applyLabCompletion,
  createInitialGrowth,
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

test('applyLabCompletion grows target dimensions, unlocks town upgrade, and advances coop quest', () => {
  const start = createInitialGrowth(BLUEPRINT_PRESETS[0]);
  const result = applyLabCompletion(start, {
    labId: 'solar',
    gains: { concepts: 12, spatial: 8 },
    townUpgrade: 'solar_grid',
    coopIncrement: 1,
  });
  assert.equal(result.radar.concepts, start.radar.concepts + 12);
  assert.equal(result.radar.spatial, start.radar.spatial + 8);
  assert.ok(result.completedLabs.includes('solar'));
  assert.ok(result.townUpgrades.includes('solar_grid'));
  assert.equal(result.coopCount, INITIAL_COOP_PROGRESS + 1);
});

test('growth radar values cap cleanly at 100 and never duplicate upgrades', () => {
  let state = createInitialGrowth(BLUEPRINT_PRESETS[1]);
  for (let i = 0; i < 10; i++) {
    state = applyLabCompletion(state, {
      labId: 'triage',
      gains: { readiness: 20, logic: 20 },
      townUpgrade: 'clinic_wing',
      coopIncrement: 1,
    });
  }
  assert.equal(state.radar.readiness, 100);
  assert.equal(state.radar.logic, 100);
  assert.equal(state.townUpgrades.filter((u) => u === 'clinic_wing').length, 1);
});
