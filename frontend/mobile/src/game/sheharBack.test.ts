/// <reference types="node" />
// The phone's back button inside Naya Shehar (FR-15): it pauses instead of quitting the week.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { backAction } from './sheharBack.ts';

test('back during play opens the pause screen', () => {
  assert.equal(backAction(['/play']), 'pause');
  assert.equal(backAction(['/welcome', '/intro', '/play']), 'pause');
});

test('back on the pause screen resumes', () => {
  assert.equal(backAction(['/play', '/pause']), 'back');
});

test('back on an intro screen steps back, and on the first screen leaves with the place kept', () => {
  assert.equal(backAction(['/welcome', '/intro']), 'back');
  assert.equal(backAction(['/welcome']), 'leave');
  assert.equal(backAction([]), 'leave');
});
