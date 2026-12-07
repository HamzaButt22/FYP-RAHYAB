import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BUG_HUNTER_LEVELS,
  SOLAR_LEVELS,
  TRIAGE_CASES,
  evaluateBugRouter,
  evaluateSolarGrid,
  evaluateTriageCase,
  moveRule,
} from './tryADay.ts';

test('every solar level: all on trips, all off is underpowered, the sample answer is stable', () => {
  assert.ok(SOLAR_LEVELS.length >= 5);
  for (const level of SOLAR_LEVELS) {
    const allOn = Object.fromEntries(level.branches.map((b) => [b.id, true]));
    assert.equal(evaluateSolarGrid(level, allOn).status, 'overload', level.id);
    assert.equal(evaluateSolarGrid(level, {}).status, 'underpowered', level.id);
    const solved = evaluateSolarGrid(level, level.sampleSolution);
    assert.equal(solved.status, 'stable', level.id);
    assert.equal(solved.watts, solved.totalAmps * level.voltage);
  }
});

test('every bug hunter level starts buggy and its answer passes, using only the rules it started with', () => {
  assert.ok(BUG_HUNTER_LEVELS.length >= 5);
  for (const level of BUG_HUNTER_LEVELS) {
    assert.equal(evaluateBugRouter(level, level.buggyRules).allPassed, false, `${level.id} starts fixed`);
    assert.equal(evaluateBugRouter(level, level.solutionRules).allPassed, true, `${level.id} answer fails`);
    assert.deepEqual(
      level.solutionRules.map((r) => r.id).sort(),
      level.buggyRules.map((r) => r.id).sort(),
      `${level.id} answer must reuse the same rule slots`,
    );
  }
});

test('rule order matters: the first matching rule wins', () => {
  const level = BUG_HUNTER_LEVELS[1]; // late slip line
  const fixed = moveRule(level.buggyRules, 1, -1);
  assert.equal(fixed[0].condition, 'isLate');
  assert.equal(evaluateBugRouter(level, fixed).allPassed, true);
  assert.equal(moveRule(fixed, 0, -1), fixed, 'cannot move the top rule up');
});

test('triage cases accept only the exact check + care pair, and every option id exists', () => {
  assert.ok(TRIAGE_CASES.length >= 5);
  for (const c of TRIAGE_CASES) {
    assert.ok(c.checks.some((x) => x.id === c.correctCheckId), c.id);
    assert.ok(c.careOptions.some((x) => x.id === c.correctCareId), c.id);
    assert.equal(evaluateTriageCase(c, c.correctCheckId, c.correctCareId).passed, true);
    const wrongCare = c.careOptions.find((x) => x.id !== c.correctCareId)!;
    assert.equal(evaluateTriageCase(c, c.correctCheckId, wrongCare.id).passed, false);
  }
});
