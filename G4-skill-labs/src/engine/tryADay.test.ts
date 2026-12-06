import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BUG_HUNTER_LEVELS,
  SOLAR_LEVELS,
  TRIAGE_CASES,
  evaluateBugRouter,
  evaluateSolarGrid,
  evaluateTriageCase,
} from './tryADay.ts';

test('solar grid rejects overload and missing critical rooms, accepts balanced solution', () => {
  const level = SOLAR_LEVELS[0];
  // Overload: all ON
  const allOn = Object.fromEntries(level.branches.map((b) => [b.id, true]));
  assert.equal(evaluateSolarGrid(level, allOn).status, 'overload');

  // Missing critical room: all OFF
  const allOff = Object.fromEntries(level.branches.map((b) => [b.id, false]));
  assert.equal(evaluateSolarGrid(level, allOff).status, 'underpowered');

  // Valid configuration exists
  const solved = evaluateSolarGrid(level, level.sampleSolution);
  assert.equal(solved.status, 'stable');
  assert.ok(solved.totalAmps <= level.maxAmps);
  assert.ok(solved.totalAmps >= level.minTargetAmps);
});

test('bug hunter router evaluates ordered rules against all test cases', () => {
  const level = BUG_HUNTER_LEVELS[0];
  const bad = evaluateBugRouter(level, level.buggyRules);
  assert.equal(bad.allPassed, false);

  const good = evaluateBugRouter(level, level.solutionRules);
  assert.equal(good.allPassed, true);
  assert.equal(good.results.length, level.testCases.length);
});

test('triage cases accept exact diagnostic + care pair and reject unsafe moves', () => {
  const c = TRIAGE_CASES[0];
  const wrong = evaluateTriageCase(c, 'wrong_check', c.correctCareId);
  assert.equal(wrong.passed, false);

  const right = evaluateTriageCase(c, c.correctCheckId, c.correctCareId);
  assert.equal(right.passed, true);
});
