import assert from 'node:assert/strict';
import test from 'node:test';

import { algebraScaleTheme } from './algebraScale.ts';
import { bugHunterTheme } from './bugHunter.ts';
import { chemBalanceTheme } from './chemBalance.ts';
import { dispatchMemoryTheme } from './dispatchMemory.ts';
import { familyTalkTheme } from './familyTalk.ts';
import { logicGridTheme } from './logicGrid.ts';
import { mindsetLabTheme } from './mindsetLab.ts';
import { solarTheme } from './solar.ts';
import { spatialNetTheme } from './spatialNet.ts';
import { triageTheme } from './triage.ts';
import type { GameTheme } from './types.ts';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const THEMES: Record<string, GameTheme> = {
  solar: solarTheme, bugHunter: bugHunterTheme, triage: triageTheme, logicGrid: logicGridTheme,
  spatialNet: spatialNetTheme, dispatchMemory: dispatchMemoryTheme, algebraScale: algebraScaleTheme,
  chemBalance: chemBalanceTheme, familyTalk: familyTalkTheme, mindsetLab: mindsetLabTheme,
};

// [foreground, background] pairs that carry text in the lab screens.
const TEXT_PAIRS: [string, string][] = [
  ['text', 'bg'], ['text', 'surface'], ['text', 'sunken'], ['muted', 'surface'], ['muted', 'sunken'], ['muted', 'bg'],
  ['primaryText', 'surface'], ['primaryText', 'sunken'], ['secondaryText', 'surface'], ['secondaryText', 'sunken'],
  ['onPrimary', 'primary'], ['onSecondary', 'secondary'], ['onAccent', 'accent'],
  ['success', 'surface'], ['danger', 'surface'], ['success', 'sunken'], ['danger', 'sunken'],
];

for (const [name, theme] of Object.entries(THEMES)) {
  test(`${name} theme keeps text at WCAG AA (4.5:1)`, () => {
    const c = theme.colors as unknown as Record<string, string>;
    for (const [fg, bg] of TEXT_PAIRS) {
      const ratio = contrast(c[fg], c[bg]);
      assert.ok(ratio >= 4.5, `${name}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  });
}

test('chem atom labels stay readable on their atom colour', () => {
  const b = chemBalanceTheme.board as Record<string, string>;
  for (const el of ['H', 'O', 'C', 'N', 'Na', 'Cl', 'Mg', 'Fe']) {
    const ratio = contrast(b[`${el}_text`], b[el]);
    assert.ok(ratio >= 4.5, `${el} label is ${ratio.toFixed(2)}:1`);
  }
});
