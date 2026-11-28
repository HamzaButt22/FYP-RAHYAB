/// <reference types="node" />
// Run with `pnpm test`. The local storage the two full games share (localStore.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { gamePrefix, scopeFor, stringStore, type LocalKv } from './localStore.ts';

/** The same behaviour as SqliteKv, in memory (values go through JSON like the real table). */
class MemoryKv implements LocalKv {
  readonly rows = new Map<string, string>();
  get<T>(key: string): T | null {
    const v = this.rows.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }
  set(key: string, value: unknown): void {
    this.rows.set(key, JSON.stringify(value));
  }
  keys(prefix: string): string[] {
    return [...this.rows.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
  remove(key: string): void {
    this.rows.delete(key);
  }
  setMany(entries: readonly (readonly [string, unknown])[]): void {
    for (const [k, v] of entries) this.set(k, v);
  }
}

test('the scope is stable, differs between students, and is not the id', () => {
  const a = '0192f3c8-7a1e-7c3d-9b2a-5f1e2d3c4b5a';
  const b = '0192f3c8-7a1e-7c3d-9b2a-5f1e2d3c4b5b';
  assert.equal(scopeFor(a), scopeFor(a));
  assert.notEqual(scopeFor(a), scopeFor(b));
  assert.match(scopeFor(a), /^s[0-9a-f]{14}$/);
  assert.ok(!scopeFor(a).includes(a.slice(0, 8)));
  assert.notEqual(scopeFor(''), scopeFor(a));
});

test('the prefix is per game and per student, and a bad scope falls back safely', () => {
  assert.equal(gamePrefix('valley', 'sabc'), 'valley:sabc:');
  assert.equal(gamePrefix('mela', 'sabc'), 'mela:sabc:');
  assert.equal(gamePrefix('mela', undefined), 'mela:default:');
  assert.equal(gamePrefix('mela', 'has space:and/slash'), 'mela:default:');
});

test('a string store keeps strings under its prefix and lists keys without it', async () => {
  const kv = new MemoryKv();
  const s = stringStore(kv, 'valley:sa:');
  assert.equal(await s.getItem('x'), null);
  await s.setItem('x', '{"a":1}');
  assert.equal(await s.getItem('x'), '{"a":1}');
  await s.multiSet([
    ['evt:2', 'b'],
    ['evt:1', 'a'],
  ]);
  assert.deepEqual(await s.getAllKeys(), ['evt:1', 'evt:2', 'x']);
  assert.deepEqual(await s.multiGet(['evt:1', 'nope']), [
    ['evt:1', 'a'],
    ['nope', null],
  ]);
  await s.multiRemove(['evt:1']);
  await s.removeItem('x');
  assert.deepEqual(await s.getAllKeys(), ['evt:2']);
  assert.deepEqual([...kv.rows.keys()], ['valley:sa:evt:2']);
});

test('two students and two games never see each other', async () => {
  const kv = new MemoryKv();
  const aValley = stringStore(kv, gamePrefix('valley', 'sa'));
  const bValley = stringStore(kv, gamePrefix('valley', 'sb'));
  const aMela = stringStore(kv, gamePrefix('mela', 'sa'));
  await aValley.setItem('active', 'session-a');
  await bValley.setItem('active', 'session-b');
  await aMela.setItem('profile', 'mela-a');
  assert.equal(await aValley.getItem('active'), 'session-a');
  assert.equal(await bValley.getItem('active'), 'session-b');
  assert.equal(await aValley.getItem('profile'), null);
  assert.deepEqual(await aMela.getAllKeys(), ['profile']);
  assert.deepEqual(await bValley.getAllKeys(), ['active']);
});

test('a value that is not a string reads as missing, never as a crash', async () => {
  const kv = new MemoryKv();
  kv.set('mela:sa:weird', { not: 'a string' });
  assert.equal(await stringStore(kv, 'mela:sa:').getItem('weird'), null);
});
