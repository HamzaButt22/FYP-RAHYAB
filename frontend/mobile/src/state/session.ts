// The students' sign-ins on this phone (ADR-0011, FR-07). Each profile has its own refresh token in the
// Keystore-backed secure store; the 15-minute access token lives only in memory, for the profile playing now.
// Neither works on another phone: every refresh is signed with this phone's device key (modules/device-key),
// which all profiles on the phone share. The list of profiles (profiles.ts) is kept here too.

import * as SecureStore from 'expo-secure-store';

import { postJson } from '@/api/client';
import { signRefresh } from '../../modules/device-key';
import { EMPTY, removeProfile, upsertProfile, type ProfileEntry, type Registry } from './profiles';

export type ConsentState = 'pending' | 'granted' | 'withdrawn';

export type TokenPair = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  student_id: string;
  consent_state: ConsentState;
};

export type Session = { studentId: string; consentState: ConsentState };

const REGISTRY = 'profiles.v1';
const tokenKey = (studentId: string) => `session.${studentId}.refresh_token`;
// Before shared phones (FR-07) the one sign-in lived under these keys; loadRegistry moves it.
const LEGACY = {
  refreshToken: 'session.refresh_token',
  studentId: 'session.student_id',
  consentState: 'session.consent_state',
  onboardingDone: 'onboarding.done',
} as const;

let access: { token: string; expiresAt: number; studentId: string } | null = null;
let registry: Registry | null = null;

const consentOf = (s: string | null): ConsentState => (s === 'granted' || s === 'withdrawn' ? s : 'pending');

async function writeRegistry(next: Registry): Promise<Registry> {
  registry = next;
  await SecureStore.setItemAsync(REGISTRY, JSON.stringify(next));
  return next;
}

/** The profiles on this phone. The first call after an update moves the old single sign-in into the list. */
export async function loadRegistry(): Promise<Registry> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (registry) return registry;
    const read = await readRegistry();
    if (read) return read;
  }
  // The Keystore did not answer. Start as an empty phone, but write nothing: one bad read must never sign
  // the students out, and the next start reads the list again.
  return EMPTY;
}

async function readRegistry(): Promise<Registry | null> {
  try {
    const raw = await SecureStore.getItemAsync(REGISTRY);
    if (raw) {
      const parsed = JSON.parse(raw) as Registry;
      registry = { active: parsed.active ?? null, list: Array.isArray(parsed.list) ? parsed.list : [] };
      return registry;
    }
    const legacyId = await SecureStore.getItemAsync(LEGACY.studentId);
    const legacyToken = await SecureStore.getItemAsync(LEGACY.refreshToken);
    let next = EMPTY;
    if (legacyId && legacyToken) {
      await SecureStore.setItemAsync(tokenKey(legacyId), legacyToken);
      next = upsertProfile(EMPTY, {
        studentId: legacyId,
        nickname: '', // filled in from the profile the next time it loads
        consentState: consentOf(await SecureStore.getItemAsync(LEGACY.consentState)),
        onboarded: (await SecureStore.getItemAsync(LEGACY.onboardingDone)) === 'yes',
      });
    }
    await writeRegistry(next);
    await Promise.all(Object.values(LEGACY).map((key) => SecureStore.deleteItemAsync(key)));
    return next;
  } catch {
    return null;
  }
}

/** A new sign-in from joining: the profile is added (or updated) and becomes the one playing. */
export async function saveTokens(pair: TokenPair, who: Partial<Pick<ProfileEntry, 'nickname' | 'name' | 'roll' | 'alone'>> = {}): Promise<Session> {
  await SecureStore.setItemAsync(tokenKey(pair.student_id), pair.refresh_token);
  const reg = await loadRegistry();
  const old = reg.list.find((p) => p.studentId === pair.student_id);
  await writeRegistry(
    upsertProfile(reg, {
      studentId: pair.student_id,
      nickname: who.nickname ?? old?.nickname ?? '',
      name: who.name ?? old?.name,
      roll: who.roll ?? old?.roll,
      alone: who.alone ?? old?.alone,
      consentState: pair.consent_state,
      onboarded: old?.onboarded ?? false,
    }),
  );
  access = { token: pair.access_token, expiresAt: expiry(pair), studentId: pair.student_id };
  return { studentId: pair.student_id, consentState: pair.consent_state };
}

// Refresh a minute early so a request never leaves with a token about to expire.
const expiry = (pair: TokenPair) => Date.now() + (pair.expires_in - 60) * 1000;

/** Changes one profile's entry (consent, onboarding, nickname) without changing who is playing. */
export async function updateProfile(studentId: string, change: Partial<Omit<ProfileEntry, 'studentId'>>): Promise<Registry> {
  const reg = await loadRegistry();
  const entry = reg.list.find((p) => p.studentId === studentId);
  return entry ? writeRegistry(upsertProfile(reg, { ...entry, ...change }, false)) : reg;
}

export async function saveConsentState(state: ConsentState): Promise<void> {
  const reg = await loadRegistry();
  if (reg.active) await updateProfile(reg.active, { consentState: state });
}

/** Who plays now (null: nobody; "Who's playing?" or joining comes next). The access token is dropped. */
export async function activate(studentId: string | null): Promise<Registry> {
  access = null;
  return writeRegistry({ ...(await loadRegistry()), active: studentId });
}

/** The profile playing now, if it still has a sign-in. */
export async function loadSession(): Promise<Session | null> {
  const reg = await loadRegistry();
  const entry = reg.list.find((p) => p.studentId === reg.active);
  if (!entry || !(await SecureStore.getItemAsync(tokenKey(entry.studentId)).catch(() => null))) return null;
  return { studentId: entry.studentId, consentState: entry.consentState };
}

/** Removes one profile's sign-in from this phone (its local data is wiped by the caller). */
export async function forgetProfile(studentId: string): Promise<Registry> {
  if (access?.studentId === studentId) access = null;
  await SecureStore.deleteItemAsync(tokenKey(studentId));
  return writeRegistry(removeProfile(await loadRegistry(), studentId));
}

/** Removes the sign-in of the profile playing now. */
export async function clearSession(): Promise<void> {
  const reg = await loadRegistry();
  if (reg.active) await forgetProfile(reg.active);
  access = null;
}

/** Development builds only: every profile on this phone goes. */
export async function clearAllSessions(): Promise<void> {
  const reg = await loadRegistry();
  await Promise.all(reg.list.map((p) => SecureStore.deleteItemAsync(tokenKey(p.studentId))));
  access = null;
  await writeRegistry(EMPTY);
}

export type AccessResult = { ok: true; token: string } | { ok: false; reason: 'offline' | 'signed_out' };

let refreshing: { studentId: string; result: Promise<AccessResult> } | null = null;

/** Drops the cached access token (after a 401), so the next call refreshes it with the device key. */
export function invalidateAccessToken(): void {
  access = null;
}

/** A valid access token for the profile playing now, refreshing it (signed with the device key) when needed. */
export async function getAccessToken(): Promise<AccessResult> {
  const studentId = (await loadRegistry()).active;
  if (!studentId) return { ok: false, reason: 'signed_out' };
  if (access && access.studentId === studentId && access.expiresAt > Date.now()) return { ok: true, token: access.token };
  if (refreshing?.studentId !== studentId) {
    // A phone error (secure store or device key) is a failed try, never a crash: the sign-in is kept.
    const result = refresh(studentId).catch((): AccessResult => ({ ok: false, reason: 'offline' })).finally(() => {
      if (refreshing?.result === result) refreshing = null;
    });
    refreshing = { studentId, result };
  }
  return refreshing.result;
}

async function refresh(studentId: string): Promise<AccessResult> {
  const refreshToken = await SecureStore.getItemAsync(tokenKey(studentId));
  if (!refreshToken) return { ok: false, reason: 'signed_out' };
  const signature = await signRefresh(refreshToken);
  const result = await postJson<TokenPair>('/auth/refresh', { refresh_token: refreshToken, signature });
  if (result.ok) {
    // Saved for this profile only: switching profiles while a refresh runs never changes who is playing.
    await SecureStore.setItemAsync(tokenKey(studentId), result.data.refresh_token);
    await updateProfile(studentId, { consentState: result.data.consent_state });
    if ((await loadRegistry()).active === studentId) {
      access = { token: result.data.access_token, expiresAt: expiry(result.data), studentId };
    }
    return { ok: true, token: result.data.access_token };
  }
  if (result.kind === 'offline' || result.status !== 401) {
    // No answer, or an answer that says nothing about this sign-in (server fault, too many tries, wrong
    // address). Keep the old refresh token: the server allows one retry with it after a lost response (ADR-0011).
    return { ok: false, reason: 'offline' };
  }
  await forgetProfile(studentId); // 401: revoked, expired or signed by another key; the student joins again
  return { ok: false, reason: 'signed_out' };
}
