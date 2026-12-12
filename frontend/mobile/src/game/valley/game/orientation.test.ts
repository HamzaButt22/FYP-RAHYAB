import { test } from 'node:test';
import assert from 'node:assert/strict';

import { lockFor } from './orientation.ts';

const locks = { LANDSCAPE: 'L', PORTRAIT_UP: 'P', DEFAULT: 'D' };

test('AUDIT-5A-006 the newest open game sets the lock, and the app gets its own back when none is open', () => {
  assert.equal(lockFor([], locks), 'D');
  assert.equal(lockFor(['landscape'], locks), 'L');
  // Valley (landscape) still closing while Naya Shehar (portrait) opens: the new game wins.
  assert.equal(lockFor(['landscape', 'portrait'], locks), 'P');
  assert.equal(lockFor(['portrait', 'landscape'], locks), 'L');
});
