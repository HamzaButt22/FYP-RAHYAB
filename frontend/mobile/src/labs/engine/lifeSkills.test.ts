import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  FAMILY_TALK_SCENARIOS,
  MINDSET_CHALLENGES,
  choiceTone,
  evaluateMindsetChoice,
  initialFamilyState,
  stepFamilyTalk,
} from './lifeSkills.ts';

const play = (scenario: (typeof FAMILY_TALK_SCENARIOS)[number], pickIndex: (n: number) => number) => {
  let state = initialFamilyState();
  for (const scene of scenario.scenes) {
    if (state.outcome !== 'ongoing') break;
    state = stepFamilyTalk(state, scene.choices[pickIndex(scene.choices.length)], scenario.scenes.length);
  }
  return state;
};

test('family talk has 5 scenarios of 4 turns with a helpful, okay and hurtful answer each', () => {
  assert.ok(FAMILY_TALK_SCENARIOS.length >= 5);
  for (const sc of FAMILY_TALK_SCENARIOS) {
    assert.ok(sc.scenes.length >= 4 && sc.scenes.length <= 5, sc.id);
    assert.ok(sc.takeaway.length >= 2, sc.id);
    for (const scene of sc.scenes) {
      assert.deepEqual(scene.choices.map(choiceTone), ['helped', 'okay', 'hurt'], `${sc.id}/${scene.id}`);
    }
  }
});

test('caring, evidence-based answers win every scenario; hurtful ones stall it; all "okay" is not enough', () => {
  for (const sc of FAMILY_TALK_SCENARIOS) {
    assert.equal(play(sc, () => 0).outcome, 'strong', `${sc.id} best path`);
    assert.equal(play(sc, () => 2).outcome, 'stalled', `${sc.id} worst path`);
    assert.equal(play(sc, () => 1).outcome, 'stalled', `${sc.id} all-okay path`);
  }
});

test('one okay answer among good ones still wins (no single mistake ruins a talk)', () => {
  for (const sc of FAMILY_TALK_SCENARIOS) {
    let state = initialFamilyState();
    sc.scenes.forEach((scene, i) => {
      state = stepFamilyTalk(state, scene.choices[i === 1 ? 1 : 0], sc.scenes.length);
    });
    assert.equal(state.outcome, 'strong', sc.id);
  }
});

test('mindset lab: 5 challenges, a miss on stretch asks for a strategy shift, and messages carry no numbers', () => {
  assert.ok(MINDSET_CHALLENGES.length >= 5);
  for (const ch of MINDSET_CHALLENGES) {
    assert.ok(ch.strategies.some((s) => s.id === ch.bestStrategyId), ch.id);
    assert.ok(ch.safeAnswerIndex < ch.safeOptions.length && ch.stretchAnswerIndex < ch.stretchOptions.length, ch.id);
  }
  const ch = MINDSET_CHALLENGES[0];
  assert.equal(evaluateMindsetChoice(ch, 'stretch', false).needsStrategyShift, true);
  const recovered = evaluateMindsetChoice(ch, 'stretch', true, ch.bestStrategyId);
  assert.equal(recovered.needsStrategyShift, false);
  assert.doesNotMatch(recovered.message, /\d/);
});

test('mindset lab: the win text speaks of a miss only after a miss', () => {
  const ch = MINDSET_CHALLENGES[0];
  const firstTry = evaluateMindsetChoice(ch, 'stretch', true);
  const comeback = evaluateMindsetChoice(ch, 'stretch', true, ch.bestStrategyId);
  assert.doesNotMatch(firstTry.message, /miss/i);
  assert.match(comeback.message, /miss/i);
  // The line added to every win banner must fit both cases.
  const en = JSON.parse(readFileSync(new URL('../../i18n/locales/en.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(en.labs.mindsetLab.win, /miss/i);
});
