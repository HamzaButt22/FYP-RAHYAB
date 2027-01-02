/// <reference types="node" />
// Joining a class, and the words of the sign-in screens (FR-03, FR-05, FR-116).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { joinRequest } from './request.ts';

const device = { device_tier: 'low', os_major: 14, app_version: '0.1.0', public_key: 'k' };
const form = { classCode: 'ASW2REDW', name: 'Test Student', rollNumber: '7', nickname: 'Golden_Maple', grade: 8, birthYear: 2011, birthMonth: 5, lang: 'en' as const };

test('joining sends the class code, the name and the roll number', () => {
  const { path, body } = joinRequest(form, device);
  assert.equal(path, '/auth/student/join');
  assert.deepEqual([body.class_code, body.name, body.roll_number, body.nickname], ['ASW2REDW', 'Test Student', '7', 'Golden_Maple']);
});

test('TC-ENR-10 the nickname is optional: an empty one is not sent', () => {
  assert.ok(!('nickname' in joinRequest({ ...form, nickname: '' }, device).body));
});

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const SCREENS = [
  '../app/(onboarding)/welcome.tsx', '../app/(onboarding)/join.tsx', '../app/(onboarding)/relink.tsx', '../app/consent.tsx',
  '../app/(tabs)/home.tsx', '../app/(tabs)/you.tsx', '../app/pin.tsx', '../app/profiles.tsx', '../components/LockedGames.tsx',
];

test('every text key on the sign-in, family OK and Home screens exists', () => {
  const en = JSON.parse(read('../i18n/locales/en.json'));
  const missing: string[] = [];
  for (const file of SCREENS) {
    for (const [, key] of read(file).matchAll(/'((?:onboarding|consent|relink|profiles|common|home|crash)\.[A-Za-z0-9_.]+)'/g)) {
      const value = key.split('.').reduce((o: unknown, p) => (o as Record<string, unknown> | undefined)?.[p], en);
      if (typeof value !== 'string' && !Array.isArray(value)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the three ways to a family OK are all reachable: the school email, a paper slip and the family link', () => {
  for (const file of SCREENS) assert.ok(existsSync(new URL(file, import.meta.url)));
  const consent = read('../app/consent.tsx');
  for (const part of ['<SchoolEmailConsent', '<SlipConsent', '<FamilyLinkConsent', 'claimSlip(', 'makeFamilyLink(']) assert.ok(consent.includes(part), part);
  assert.match(read('../app/(onboarding)/welcome.tsx'), /individualOffered/); // shown only when the server offers it
});
