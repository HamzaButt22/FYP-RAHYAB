/// <reference types="node" />
// Run with `pnpm test`. The five mobile size tiers (design/specs/responsive.md): which tier each common device
// width falls in, and that phones never get a content width wider than the screen.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getLayout } from './tokens.ts';

test('device widths land in the right tier, with tablets in two or three columns', () => {
  const cases: [number, string, number, boolean][] = [
    [320, 'compactPhone', 1, false],
    [360, 'compactPhone', 1, false],
    [390, 'phone', 1, false],
    [402, 'phone', 1, false],
    [412, 'largePhone', 1, false],
    [440, 'largePhone', 1, false],
    [600, 'compactTablet', 2, false],
    [744, 'compactTablet', 2, false],
    [820, 'tablet', 2, true],
    [1024, 'tablet', 3, true],
    [1366, 'tablet', 3, true], // a large iPad in landscape: still a tablet, no desktop layout
  ];
  for (const [width, sizeClass, columns, sidebar] of cases) {
    const l = getLayout(width);
    assert.deepEqual([l.sizeClass, l.columns, l.sidebar], [sizeClass, columns, sidebar], `width ${width}`);
  }
});

test('only a device at least 600 on its shortest side is a tablet; a phone on its side is not', () => {
  const cases: [number, number, string, number, boolean][] = [
    [915, 412, 'phoneLandscape', 2, false], // large phone turned sideways: no sidebar
    [800, 360, 'phoneLandscape', 2, false],
    [568, 320, 'largePhone', 1, false], // small phone sideways, still under 600 wide
    [960, 600, 'tablet', 2, true], // compact tablet turned sideways
    [1180, 820, 'tablet', 3, true],
    [1366, 1024, 'tablet', 3, true],
    [744, 1133, 'compactTablet', 2, false],
    [400, 1000, 'phone', 1, false], // a tablet app in split screen: phone layout
  ];
  for (const [width, height, sizeClass, columns, sidebar] of cases) {
    const l = getLayout(width, height);
    assert.deepEqual([l.sizeClass, l.columns, l.sidebar], [sizeClass, columns, sidebar], `${width} x ${height}`);
  }
  assert.equal(getLayout(915, 412).readingMaxWidth, 600); // reading text stays a readable width
});

test('content always fits the window: phones use the full width, tablets cap it', () => {
  for (const width of [320, 360, 390, 412, 440, 600, 744, 820, 1024, 1366]) {
    const l = getLayout(width);
    assert.ok(Math.min(l.contentMaxWidth, width) - 2 * l.gutter > 0, `width ${width}`);
    assert.ok(l.readingMaxWidth <= l.contentMaxWidth, `width ${width}`);
    if (width < 600) assert.equal(l.contentMaxWidth, width);
  }
  assert.equal(getLayout(359).displayScale, 0.85); // narrower than the baseline: headings one step smaller
  assert.equal(getLayout(360).displayScale, 1);
});
