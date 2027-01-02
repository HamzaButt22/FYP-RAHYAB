/// <reference types="node" />
// Run with `pnpm test`. A window of Apna Mela is never open twice (overlays.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withOverlay } from './overlays.ts';

test('a double tap opens a window once', () => {
  const picker = { name: 'stallSelect' };
  const once = withOverlay([], picker);
  assert.equal(withOverlay(once, { name: 'stallSelect' }), once);
});

test('different windows, and different questions, still open over each other', () => {
  let open: { name: string; title?: string }[] = [];
  for (const o of [{ name: 'pause' }, { name: 'settings' }, { name: 'confirm', title: 'A' }, { name: 'confirm', title: 'B' }]) open = withOverlay(open, o);
  assert.equal(open.length, 4);
});
