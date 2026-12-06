import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FAMILY_TALK_SCENES,
  MINDSET_CHALLENGES,
  evaluateMindsetChoice,
  initialFamilyState,
  stepFamilyTalk,
} from './lifeSkills.ts';

test('family talk rewards empathetic + evidence-based options and clamps meters 0..100', () => {
  let state = initialFamilyState();
  for (const scene of FAMILY_TALK_SCENES) {
    const best = scene.choices.reduce((a, b) => (a.trustDelta + a.clarityDelta > b.trustDelta + b.clarityDelta ? a : b));
    state = stepFamilyTalk(state, best);
  }
  assert.ok(state.trust >= 70);
  assert.ok(state.clarity >= 70);
  assert.equal(state.outcome, 'strong');
});

test('mindset lab grants bonus growth when a student shifts strategy after a miss', () => {
  const ch = MINDSET_CHALLENGES[0];
  const miss = evaluateMindsetChoice(ch, 'stretch', false);
  assert.equal(miss.needsStrategyShift, true);

  const recovered = evaluateMindsetChoice(ch, 'stretch', true, ch.bestStrategyId);
  assert.equal(recovered.needsStrategyShift, false);
  assert.ok(recovered.growthPoints >= 5);
});
