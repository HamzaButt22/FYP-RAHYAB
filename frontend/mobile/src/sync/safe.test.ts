/// <reference types="node" />
// Run with `pnpm test`. The storage guards (safe.ts): a damaged record or a failed open never ends the app.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isUnreadableFile, openOnce, parseOrNull } from './safe.ts';

test('a damaged record counts as not saved', () => {
  assert.deepEqual(parseOrNull('{"a":1}'), { a: 1 });
  for (const bad of ['{"a":', '', null, undefined]) assert.equal(parseOrNull(bad), null);
});

test('opening is shared while it works, and tried again after it failed', async () => {
  let calls = 0;
  const open = openOnce(async () => {
    calls++;
    if (calls === 1) throw new Error('database is locked');
    return calls;
  });
  await assert.rejects(Promise.all([open(), open()]));
  assert.equal(calls, 1);
  assert.equal(await open(), 2);
  assert.equal(await open(), 2);
});

test('only a file that can never be read may be replaced', () => {
  assert.ok(isUnreadableFile(new Error('Error code 26: file is not a database')));
  assert.ok(isUnreadableFile(new Error('call rejected', { cause: new Error('database disk image is malformed') })));
  for (const passing of ['database is locked', 'Error code 13: database or disk is full', 'disk I/O error']) {
    assert.equal(isUnreadableFile(new Error(passing)), false);
  }
});
