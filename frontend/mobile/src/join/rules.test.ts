/// <reference types="node" />
// Run with `pnpm test` (Node's built-in test runner; Node 24 runs TypeScript directly).
// The nickname cases are the server's (backend/api/tests/test_join_rules.py), so both sides agree.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ageInMonths,
  birthYears,
  claimCodeProblem,
  classCodeProblem,
  cleanNickname,
  familyOkGiven,
  formatClaimCode,
  cleanRoll,
  formatClassCode,
  fullClassCode,
  nameProblem,
  rollProblem,
  isUnderMinimumAge,
  looksLikeFullName,
  nicknameProblem,
  pakistanToday,
} from './rules.ts';

test('class codes are formatted as they are typed', () => {
  assert.equal(formatClassCode('asw2 redw'), 'ASW2REDW');
  assert.equal(formatClassCode('r y b - 4 k'), 'RYB4K');
  assert.equal(formatClassCode('ASW2REDWX'), 'ASW2REDW'); // extra characters are dropped
  assert.equal(fullClassCode('ryb4k2'), 'RYB-4K2'); // a code from before January 2027
  assert.equal(fullClassCode('asw2redw'), 'ASW2REDW');
  assert.equal(formatClaimCode('ab23cd45'), 'AB23-CD45');
});

test('class code problems', () => {
  assert.equal(classCodeProblem('ASW2REDW'), null);
  assert.equal(classCodeProblem('ASW2RED'), 'format');
  assert.equal(classCodeProblem('RYB-4K2'), null);
  assert.equal(classCodeProblem('RYB-4K'), 'format');
  assert.equal(classCodeProblem('RY4-4K2'), 'format'); // the first three are letters
  assert.equal(classCodeProblem('RYB-4K0'), 'lookalike'); // codes never use 0, O, 1 or I
  assert.equal(classCodeProblem('ROB-4K2'), 'lookalike');
  assert.equal(claimCodeProblem('AB23-CD45'), null);
  assert.equal(claimCodeProblem('AB23-CD4'), 'format');
});

test('nicknames are cleaned like the server cleans them', () => {
  assert.equal(cleanNickname('ali‮'), 'ali');
  assert.equal(cleanNickname('​ali'), 'ali');
  assert.equal(cleanNickname('  a   b '), 'a b');
  assert.equal(cleanNickname('Ayesha⁦_10⁩'), 'Ayesha_10');
});

const NICKNAMES: [string, string | null][] = [
  ['ali03001234567', 'contains_phone'],
  ['a@b.com', 'contains_phone'],
  ['a', 'too_short'],
  ['\u{1F600}', 'too_short'], // one emoji
  ['a'.repeat(21), 'too_long'],
  ['<script>', 'format'],
  ['ab\u{1F600}', 'format'],
  ['Ayesha_10', null],
  ['عائشہ', null], // Urdu script
  ['اَلِف', null], // Urdu with vowel marks
  ['a123456', null],
  ['a1234567', 'contains_phone'],
  ['۰۳۰۰۱۲۳۴۵۶۷', 'contains_phone'], // Urdu digits
  ['Ayesha Khan', 'full_name'],
  ['Ayesha', null],
];

for (const [nickname, problem] of NICKNAMES) {
  test(`nickname ${JSON.stringify(nickname)} -> ${problem}`, () => {
    assert.equal(nicknameProblem(nickname), problem);
  });
}

test('full names in every script the server knows', () => {
  const ayeshaKhanUrdu = 'عائشہ خان';
  const ayeshaKhanArabicHeh = 'عائشه خان';
  const fatimaMalikWithMark = 'فاطِمہ ملک';
  for (const full of [
    'Ayesha Khan',
    'ayesha_khan',
    'Ali10Butt',
    'Muhammad Ali',
    ayeshaKhanUrdu,
    ayeshaKhanArabicHeh,
    fatimaMalikWithMark,
  ]) {
    assert.equal(looksLikeFullName(full), true, full);
  }
  for (const ok of ['Ali Ali', 'Ayesha_10', 'Khan', 'Cool Ali', 'Star Gazer']) {
    assert.equal(looksLikeFullName(ok), false, ok);
  }
});

test('age is counted in whole months in Pakistan time', () => {
  const today = { year: 2026, month: 11 };
  assert.equal(ageInMonths(2013, 12, today), 155);
  assert.equal(isUnderMinimumAge(2013, 12, today), true); // 12 years 11 months
  assert.equal(isUnderMinimumAge(2013, 11, today), false); // exactly 13
  assert.equal(isUnderMinimumAge(2099, 1, today), true); // a future date gets the same stop
  // 19:30 UTC on 31 Oct is already 1 Nov in Pakistan.
  assert.deepEqual(pakistanToday(new Date(Date.UTC(2026, 9, 31, 19, 30))), { year: 2026, month: 11 });
});

test('the year picker reaches the stop screen and adult ages', () => {
  const years = birthYears({ year: 2026, month: 11 });
  assert.equal(years[0], 2018);
  assert.equal(years.at(-1), 1986);
});

// TC-IND-03 (phone side): a student who joined on their own learns the family said OK from GET /consents.
test('familyOkGiven: a parent or self consent that is not withdrawn counts, nothing else does', () => {
  assert.equal(familyOkGiven([]), false);
  assert.equal(familyOkGiven([{ type: 'research', withdrawn_at: null }]), false);
  assert.equal(familyOkGiven([{ type: 'parent', withdrawn_at: '2026-12-10T10:00:00Z' }]), false);
  assert.equal(familyOkGiven([{ type: 'parent', withdrawn_at: null }]), true);
  assert.equal(familyOkGiven([{ type: 'self' }]), true);
});

test('TC-ENR-11 name and roll number follow the server rules', () => {
  assert.equal(nameProblem('Test Student'), null);
  assert.equal(nameProblem("D'Souza-Khan"), null);
  assert.deepEqual(['', 'A', 'a@b', '03001234567', 'Ab1', '. -', 'x'.repeat(61)].map(nameProblem),
    ['required', 'too_short', 'contains_phone', 'contains_phone', 'format', 'format', 'too_long']);
  assert.deepEqual([' 007 ', '000', '10-a 3', 'bs/12'].map(cleanRoll), ['7', '0', '10-A3', 'BS/12']);
  assert.deepEqual(['7', '', '-7', '7_', '1234567890123'].map(rollProblem), [null, 'required', 'format', 'format', 'too_long']);
});
