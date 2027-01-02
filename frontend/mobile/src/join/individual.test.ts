/// <reference types="node" />
// Joining on your own and the family link (FR-03, FR-05 c; TC-IND-01, TC-IND-03 phone side).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { joinRequest } from './request.ts';

const device = { device_tier: 'low', os_major: 14, app_version: '0.1.0', public_key: 'k' };
const form = { name: 'Test Student', rollNumber: '7', nickname: 'Golden_Maple', grade: 10, birthYear: 2011, birthMonth: 5, lang: 'en' as const };

test('TC-IND-01 joining on your own goes to /individual and sends no class code', () => {
  const { path, body } = joinRequest({ ...form, classCode: null }, device);
  assert.equal(path, '/auth/student/individual');
  assert.deepEqual(Object.keys(body).sort(), ['birth_month', 'birth_year', 'device', 'grade', 'lang', 'nickname']);
  assert.equal(body.grade, 10);
});

test('joining a class still sends the class code to /join', () => {
  const { path, body } = joinRequest({ ...form, classCode: 'ASW2REDW' }, device);
  assert.equal(path, '/auth/student/join');
  assert.equal(body.class_code, 'ASW2REDW');
  assert.deepEqual([body.name, body.roll_number], ['Test Student', '7']);
  assert.equal(body.nickname, 'Golden_Maple');
});

test('TC-ENR-10 the nickname is optional in a class: an empty one is not sent', () => {
  const { body } = joinRequest({ ...form, nickname: '', classCode: 'ASW2REDW' }, device);
  assert.ok(!('nickname' in body));
});

// Every text key the join and family-OK screens use exists in en.json (a missing one shows the raw key).
const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8'));
const SCREENS = ['../app/(onboarding)/welcome.tsx', '../app/(onboarding)/join.tsx', '../app/consent.tsx', '../app/(onboarding)/relink.tsx'];

test('every text key on the welcome, join, family OK and re-link screens exists', () => {
  const missing: string[] = [];
  for (const file of SCREENS) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    for (const [, key] of source.matchAll(/'((?:onboarding|consent|relink|profiles|common)\.[A-Za-z0-9_.]+)'/g)) {
      const value = key.split('.').reduce((o: unknown, p) => (o as Record<string, unknown> | undefined)?.[p], en);
      if (typeof value !== 'string' && !Array.isArray(value)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
  assert.match(en.consent.link.message, /\{\{url\}\}/); // the link must be in the message
});
