/// <reference types="node" />
// Run with `pnpm test`. The app's accessibility settings (FR-97) as each full game takes them, so a student
// sets them once under You and both games follow.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { gameTextScale, melaSettings, sheharSettings } from './appSettings.ts';

const base = { week: 1, practice: false, a11yMode: false, reducedMotion: false, haptics: true, sound: true, textScale: 1, highContrast: false };

test('FR-97 a game text size is the nearest it has, never above the app size', () => {
  assert.deepEqual([1, 1.25, 1.5, 2].map(gameTextScale), [1, 1.15, 1.3, 1.3]);
  assert.equal(gameTextScale(undefined), 1);
});

test('FR-97 Apna Mela takes vibration, sound, motion, contrast and text size from the app', () => {
  assert.deepEqual(melaSettings({ ...base, haptics: false, sound: false, reducedMotion: true, highContrast: true, textScale: 2 }), {
    haptics: false,
    music_on: false,
    sfx_on: false,
    reduce_motion: true,
    high_contrast: true,
    text_scale: 1.3,
  });
  // A host that sends none of them (the game lab, contract 2.1.0) leaves the game's own settings alone.
  assert.deepEqual(melaSettings({ week: 1, practice: false, a11yMode: false, reducedMotion: false }), { reduce_motion: false });
});

test('FR-97 Naya Shehar takes vibration, sound, motion and text size from the app', () => {
  assert.deepEqual(sheharSettings({ ...base, haptics: false, sound: false, reducedMotion: true, textScale: 1.25 }), {
    accessibleMode: false,
    reducedMotion: 'on',
    haptics: false,
    sound: false,
    textScale: 1.15,
  });
  assert.deepEqual(sheharSettings({ week: 1, practice: false, a11yMode: true, reducedMotion: false }), {
    accessibleMode: true,
    reducedMotion: 'system',
  });
});
