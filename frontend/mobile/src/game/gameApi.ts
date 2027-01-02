// Keeping the server's record of each game up to date (GET and PUT /v1/me/games), for the teacher's progress
// page and the check before a result (FR-119). Only after the family's OK, and only when something changed.
// Offline it simply waits: the next step, or the next time Home opens, sends it.

import { getJson, putJson } from '../api/client';
import { getAccessToken } from '../state/session';
import { getKv } from '../sync/runtime';
import { reports, restore, type ServerGames } from './gameActions';
import { ACTIVE_PLAN, loadProgress, saveProgress } from './progress';

const sentKey = (studentId: string) => `games_sent:${studentId}`;

/** One at a time, so an older report never lands after a newer one. */
let queue: Promise<unknown> = Promise.resolve();

/** The server's view after the update, or null when it was not reached or the family has not said OK. */
export function syncGames(studentId: string, consented: boolean, force = false): Promise<ServerGames | null> {
  const next = queue.then(() => send(studentId, consented, force)).catch(() => null);
  queue = next;
  return next;
}

async function send(studentId: string, consented: boolean, force: boolean): Promise<ServerGames | null> {
  if (!studentId) return null;
  const kv = await getKv();
  const first = loadProgress(kv, studentId);
  if (first.since === undefined) saveProgress(kv, studentId, { ...first, since: Date.now() });
  if (!consented) return null;
  const access = await getAccessToken();
  if (!access.ok) return null;
  const auth = { accessToken: access.token };

  if (!loadProgress(kv, studentId).restored) {
    const r = await getJson<ServerGames>('/me/games', auth);
    if (!r.ok) return null; // never report before knowing what another phone already sent
    saveProgress(kv, studentId, restore(ACTIVE_PLAN, loadProgress(kv, studentId), r.data));
  }
  const games = reports(kv, studentId, ACTIVE_PLAN, loadProgress(kv, studentId));
  const body = JSON.stringify(games);
  if (!force && kv.get<string>(sentKey(studentId)) === body) return null;
  const r = await putJson<ServerGames>('/me/games', { games }, auth);
  if (!r.ok) return null;
  kv.set(sentKey(studentId), body);
  return r.data;
}
