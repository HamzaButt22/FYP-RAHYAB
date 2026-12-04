/// <reference types="node" />
// Run with `pnpm test`. The diary and the letter build some text keys at run time (per interest type, trend
// and callback); the typed `t` cannot check those, so this does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { RIASEC_ORDER } from '../game/picks.ts';

const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8')) as Record<string, unknown>;

function has(key: string): boolean {
  let node: unknown = en;
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object' || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' && node.length > 0;
}

test('every run-time key of the diary and the letter exists in en.json', () => {
  const keys = [
    ...RIASEC_ORDER.map((t) => `letter.line.${t}`),
    ...RIASEC_ORDER.map((t) => `results.type.${t}`),
    ...['none', 'low', 'mid', 'high', 'full'].map((m) => `letter.meaning.${m}`),
    ...['again', 'changed', 'earlier'].map((k) => `diary.callback.${k}`),
    ...['first', 'sharper', 'same', 'blurrier', 'quiet'].map((k) => `diary.hudhud.${k}`),
    ...['valley', 'mela', 'shehar', 'practice'].map((g) => `home.games.${g}.name`),
  ];
  const missing = keys.filter((k) => !has(k));
  assert.deepEqual(missing, []);
});

test('callback lines name the week and both types', () => {
  for (const k of ['again', 'changed', 'earlier']) {
    const line = (en.diary as { callback: Record<string, string> }).callback[k];
    for (const p of ['{{week}}', '{{picked}}', '{{over}}']) assert.ok(line.includes(p), `${k} lacks ${p}`);
  }
});
