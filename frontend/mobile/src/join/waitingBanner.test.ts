// TC-IND-06 the Home "waiting for your family's OK" banner offers what this student can actually do:
// a class student types the code from the paper slip; a student who joined on their own has no slip,
// so they get the family link (the consent screen shows the link sheet for them).
import assert from 'node:assert/strict';
import test from 'node:test';

import { waitingActionKey } from './waitingBanner.ts';

test('TC-IND-06 a student who joined on their own is offered the family link, not a slip code', () => {
  assert.equal(waitingActionKey(true), 'home.consentPendingLink');
});

test('TC-IND-06 a class student, or an unknown profile, keeps "Enter the slip code"', () => {
  assert.equal(waitingActionKey(false), 'home.consentPendingAction');
  assert.equal(waitingActionKey(undefined), 'home.consentPendingAction');
});
