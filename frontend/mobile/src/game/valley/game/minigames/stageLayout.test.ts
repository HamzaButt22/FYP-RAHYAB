import { test } from 'node:test';
import assert from 'node:assert/strict';

import { baseTargetSize, fitTargetSize, trayNeedsRoom } from './stageLayout.ts';

test('TC-GAME-VAL-01 base picture sizes are unchanged (big 150, small 84, create tiles 86 and the bowl 64)', () => {
  assert.equal(baseTargetSize('test', 'machine', true), 150);
  assert.equal(baseTargetSize('test', 'notebook', false), 84);
  assert.equal(baseTargetSize('create', 'canvas', true), 86);
  assert.equal(baseTargetSize('create', 'bowl', true), 64);
});

test('TC-GAME-VAL-01 in a short landscape stage the picture shrinks so its card stays inside the stage', () => {
  // Phone landscape (about 411 dp tall): the stage is about 120 dp, so a 150 picture (card 166) must shrink.
  const size = fitTargetSize(150, 120);
  assert.ok(size + 16 + 2 * 12 <= 120, `card ${size + 16} plus padding must fit in 120`);
  assert.ok(size >= 56, 'never smaller than a comfortable touch target');
  // Plenty of room (portrait or tablet): unchanged.
  assert.equal(fitTargetSize(150, 400), 150);
  // Not measured yet: unchanged.
  assert.equal(fitTargetSize(84, 0), 84);
});

test('TC-GAME-VAL-02 only drag and paint steps keep the tall tray, so tap and hold hints sit below the picture', () => {
  assert.equal(trayNeedsRoom('drag'), true);
  assert.equal(trayNeedsRoom('paint'), true);
  assert.equal(trayNeedsRoom('tap'), false);
  assert.equal(trayNeedsRoom('hold'), false);
  assert.equal(trayNeedsRoom(undefined), false);
});
