// Fetching the top-3 result: upload any waiting events first (so the newest play counts), then ask the
// server to compute. The server returns the stored result when nothing changed, so asking again is cheap.

import { getJson, postJson } from '../api/client';
import { loadJournal } from '../diary/store';
import { syncGames } from '../game/gameApi';
import { ACTIVE_PLAN, loadProgress } from '../game/progress';
import { allCompleted, gameStates } from '../game/status';
import { chosenValues, loadValuePicks, type WorkValuesData } from '../game/values';
import { scoredWeeksDone } from '../game/weekLoop';
import workValues from '../game/work_values.json';
import { COURSES, STAGES, STREAMS } from '../library/data';
import { cachedProfile } from '../profile/profileApi';
import { getAccessToken } from '../state/session';
import { getKv, syncNow } from '../sync/runtime';
import { stateFromProblem, type Evidence, type Recommendation, type ResultState } from './format';
import { loadAnswers, localResult } from './local';
import type { ScoringData, StreamsData } from './scorer';
import scoring from './scoring.json';

/** The server result; offline, a consented student gets the provisional one from this phone (FR-49). */
export async function computeResult(studentId: string, consented: boolean): Promise<ResultState> {
  if (!consented) return { kind: 'consent' }; // serverResult() uploads events: nothing leaves before consent (FR-05, AUDIT-5A-002)
  const state = await serverResult(studentId);
  if (state.kind !== 'offline') return state;
  try {
    const kv = await getKv();
    const progress = loadProgress(kv, studentId);
    // FR-119: offline too, no paths before all three games are finished.
    if (!allCompleted(gameStates(kv, studentId, ACTIVE_PLAN, progress))) return { kind: 'games_incomplete', waiting: false };
    const profile = cachedProfile(kv, studentId);
    if (!profile) return state; // never signed in online on this phone: nothing to rank from
    const inputs = {
      profile: {
        grade: profile.grade,
        board: profile.board,
        current_group: profile.current_group,
        marks: (profile.marks as Record<string, number> | null) ?? null,
        situation: profile.situation ?? null,
      },
      previousGroup: profile.previous_group ?? null,
      choices: loadJournal(kv, studentId).choices,
      answers: loadAnswers(kv, studentId),
      weeks: scoredWeeksDone(ACTIVE_PLAN, progress),
      values: chosenValues(loadValuePicks(kv, studentId), workValues as unknown as WorkValuesData),
    };
    return localResult(inputs, STREAMS as unknown as StreamsData, scoring as unknown as ScoringData, STAGES, COURSES);
  } catch {
    return state;
  }
}

async function serverResult(studentId: string): Promise<ResultState> {
  try {
    await syncNow(); // best effort: a failed upload still lets the server answer from what it has
  } catch {
    // the outbox could not be opened; the result is computed from what the server already has
  }
  await syncGames(studentId, true); // the server checks that every game is finished (FR-119)
  const access = await getAccessToken();
  if (!access.ok) return { kind: access.reason === 'offline' ? 'offline' : 'signed_out' };
  const r = await postJson<Recommendation>('/results/compute', {}, { accessToken: access.token });
  if (r.ok) return { kind: 'ready', result: r.data };
  if (r.kind === 'offline') return { kind: 'offline' };
  return stateFromProblem(r.status, r.code, r.errors[0]?.code, r.errors.map((e) => e.code));
}

export async function fetchEvidence(resultId: string): Promise<Evidence | null> {
  const access = await getAccessToken();
  if (!access.ok) return null;
  const r = await getJson<Evidence>(`/results/${encodeURIComponent(resultId)}/why`, { accessToken: access.token });
  return r.ok ? r.data : null;
}
