/// <reference types="node" />
// Run with `pnpm test`. Shared-phone profiles and PINs (FR-07, ADR-0011, S-19): the PIN is never kept as
// typed, ten wrong tries lock the profile even across restarts, and one profile's data is never shown or kept
// for another.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  MAX_TRIES,
  checkPin,
  isPin,
  makePin,
  pinRequired,
  sha256Hex,
  type PinState,
} from './pin.ts';
import { cardOf, localPrefixes, needsChooser, removeProfile, upsertProfile, type Registry } from './profiles.ts';

const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8'));

test('SHA-256 matches the standard test vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(
    sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
});

test('TC-ONB-12 a PIN is four digits, kept only as a salted hash', () => {
  assert.ok(isPin('0427') && !isPin('427') && !isPin('04275') && !isPin('04a7'));
  const saved = makePin('0427', 'salt-1');
  assert.ok(!JSON.stringify(saved).includes('0427'));
  assert.notEqual(makePin('0427', 'salt-2').hash, saved.hash); // the same PIN on two profiles looks different
});

test('TC-ONB-12 ten wrong tries lock the profile; the right PIN before that resets the count', () => {
  const pin = makePin('0427', 'salt');
  let state: PinState = { fails: 0 };
  for (let i = 1; i < MAX_TRIES; i++) {
    const r = checkPin(pin, '1111', state);
    assert.deepEqual([r.ok, r.state.fails, r.locked], [false, i, false]);
    state = r.state;
  }
  const good = checkPin(pin, '0427', state);
  assert.deepEqual([good.ok, good.state.fails], [true, 0]);
  for (let i = 0; i < MAX_TRIES; i++) state = checkPin(pin, '1111', state).state;
  const locked = checkPin(pin, '0427', state); // even the right PIN does not open a locked profile
  assert.deepEqual([locked.ok, locked.locked], [false, true]);
  assert.equal(MAX_TRIES, 10);
});

test('FR-07 a PIN is optional with one profile and required from two', () => {
  assert.equal(pinRequired(1), false);
  assert.equal(pinRequired(2), true);
});

const A = { studentId: 'a', nickname: 'Kite_10', consentState: 'granted' as const, onboarded: true };
const B = { studentId: 'b', nickname: 'Comet_7', consentState: 'pending' as const, onboarded: false };

test('FR-07 profiles: adding makes the new one active; removing the active one leaves nobody signed in', () => {
  let reg: Registry = { active: null, list: [] };
  reg = upsertProfile(reg, A);
  reg = upsertProfile(reg, B);
  assert.deepEqual([reg.active, reg.list.map((p) => p.studentId)], ['b', ['a', 'b']]);
  reg = upsertProfile(reg, { ...A, nickname: 'Kite_11' }, false); // an update keeps the order and who is active
  assert.deepEqual([reg.active, reg.list.map((p) => p.nickname)], ['b', ['Kite_11', 'Comet_7']]);
  assert.deepEqual(removeProfile({ active: 'a', list: [A, B] }, 'a'), { active: null, list: [B] });
  assert.deepEqual(removeProfile({ active: 'b', list: [A, B] }, 'a'), { active: 'b', list: [B] });
});

test('a student who signed out is listed by name and roll number', () => {
  const saved = { nickname: 'Kite_10', name: 'Ali Raza', roll_number: '7' };
  assert.deepEqual(cardOf({ ...A, name: 'Sana Khan', roll: '12' }, saved), { name: 'Sana Khan', roll: '12' });
  assert.deepEqual(cardOf(A, saved), { name: 'Ali Raza', roll: '7' });
  assert.deepEqual(cardOf(A, null), { name: 'Kite_10', roll: null });
});

test('TC-ONB-08 the "Who\'s playing?" screen shows with two profiles, or one with a PIN', () => {
  const one = { active: 'a', list: [A] };
  const two = { active: 'a', list: [A, B] };
  assert.equal(needsChooser(one, () => false), false);
  assert.equal(needsChooser(one, () => true), true);
  assert.equal(needsChooser(two, () => false), true);
  assert.equal(needsChooser({ active: null, list: [] }, () => false), false);
});

test("TC-ONB-13 signing out removes every local key of that profile and nobody else's", () => {
  const mine = localPrefixes('a', 'scope-a');
  const keys = ['progress:a', 'module:a:w1', 'journal:a', 'profile:a', 'settings:a', 'pin:a', 'pinFails:a',
    'valley:scope-a:x', 'mela:scope-a:day', 'shehar:scope-a:save', 'course_inputs:a', 'course_prefs:a', 'labs:a',
    'checks:a', 'my_courses:a', 'school_courses:a', 'values:a', 'puzzles:a', 'blueprint_seen:a', 'howto_seen:a:apna-mela',
    'progress:b', 'mela:scope-b:day', 'settings:phone', 'labs:b', 'values:b', 'puzzles:b', 'howto_seen:b:apna-mela'];
  const gone = keys.filter((k) => mine.some((p) => k.startsWith(p)));
  assert.deepEqual(gone, keys.slice(0, 20));
});

test('FR-07 every PIN and profile message has an English label', () => {
  for (const k of ['title', 'enterPin', 'wrong', 'locked', 'forgot', 'add', 'setTitle', 'setBody', 'confirm',
    'mismatch', 'set', 'switch', 'signOut', 'signOutHint', 'removeBody', 'removeOffline', 'needPinFirst', 'needPinToReturn', 'change']) {
    assert.equal(typeof en.profiles?.[k], 'string', k);
  }
});

test('TC-ONB-09 every re-link message has an English label', () => {
  for (const k of ['start', 'useCode', 'header', 'title', 'body', 'codeLabel', 'codeHint', 'submit', 'note']) {
    assert.equal(typeof en.relink?.[k], 'string', k);
  }
  for (const k of ['format', 'lookalike', 'notAccepted']) assert.equal(typeof en.relink?.errors?.[k], 'string', k);
});
