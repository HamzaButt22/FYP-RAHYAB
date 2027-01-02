import { describe, expect, it } from 'vitest';

import { CLASS_PAGES, GAME_IDS, contactProblem, parseRoute, routeHash, who } from './api';
import { lookup } from './i18n';
import en from './messages/en.json';

const ID = '00000000-0000-4000-8000-000000000001';

describe('class pages', () => {
  it('TC-DASH-16: every class page has an address that reads back', () => {
    for (const page of CLASS_PAGES) {
      expect(parseRoute(routeHash({ page, id: ID }))).toEqual({ page, id: ID });
      expect(lookup(`hub.nav.${page}`)).not.toContain('hub.');
    }
    expect(parseRoute(`#/class/${ID}/secrets`)).toEqual({ page: 'missing' });
  });

  it('TC-DASH-17: a student without a name shows the nickname', () => {
    expect(who({ name: 'Ali Raza', nickname: 'Kid' })).toBe('Ali Raza');
    expect(who({ name: null, nickname: 'Kid' })).toBe('Kid');
  });

  it('TC-DASH-19: a missing parent email is named, before anything is sent', () => {
    expect(contactProblem(' ')).toBe('missing');
    expect(contactProblem('nope')).toBe('emailError');
    expect(contactProblem('parent@example.com')).toBeNull();
    expect(lookup('hub.ask.noEmail', { name: 'Ali' })).toContain("email address is missing for Ali");
  });

  it('TC-DASH-20: every status the API can send has words', () => {
    for (const s of ['approved', 'pending', 'rejected', 'expired', 'revoked', 'not_asked'] as const) expect(en.hub.consent[s]).toBeTruthy();
    for (const s of ['queued', 'sent', 'failed', 'not_configured', 'dev_log', 'cancelled'] as const) expect(en.hub.message[s]).toBeTruthy();
    for (const s of ['not_started', 'in_progress', 'skipped', 'completed'] as const) expect(en.hub.status[s]).toBeTruthy();
    for (const g of GAME_IDS) expect(en.hub.game[g]).toBeTruthy();
  });
});
