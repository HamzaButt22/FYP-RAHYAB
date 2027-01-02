// Joining a class (POST /v1/auth/student/join) or on your own (POST /v1/auth/student/individual), the family
// link for a student on their own (POST /v1/share-links scope consent, GET /v1/consents), re-linking a profile with a teacher's code
// (POST /v1/auth/student/relink, FR-12) and claiming a consent slip (POST /v1/consents:claim),
// with every server answer turned into something the screens can explain (forms-and-errors.md §2, §4).

import Constants from 'expo-constants';

import { getJson, postJson, type ApiResult } from '@/api/client';
import { getAccessToken, saveConsentState, saveTokens, type Session, type TokenPair } from '@/state/session';
import { deviceInfo, getOrCreateKey } from '../../modules/device-key';
import { joinRequest, type JoinFields } from './request';
import { familyOkGiven, type ConsentRecord } from './rules';

export type JoinField = 'class_code' | 'name' | 'roll_number' | 'nickname' | 'grade' | 'birth_year' | 'birth_month';
const JOIN_FIELDS: readonly string[] = ['class_code', 'name', 'roll_number', 'nickname', 'grade', 'birth_year', 'birth_month'];

/** classCode null: joining on your own, with no class (only when the server offers it, see individualOffered). */
export type JoinForm = JoinFields;

/** Answers shared by joining and claiming. */
type CommonOutcome =
  | { kind: 'code_not_accepted' } // deliberately vague: unknown, expired or paused (NFR-74)
  | { kind: 'school_inactive' }
  | { kind: 'class_inactive' } // the school has switched this class off (FR-115)
  | { kind: 'device_blocked' } // an admin blocked this phone (admin.py device-block)
  | { kind: 'too_many'; minutes: number }
  | { kind: 'offline' }
  | { kind: 'failed' }; // the server's fault or an app bug: try again later

export type JoinOutcome =
  | { kind: 'joined'; session: Session }
  | { kind: 'fields'; errors: { field: JoinField; code: string }[] }
  | { kind: 'age_stop' }
  | CommonOutcome;

export type RelinkOutcome = { kind: 'relinked'; session: Session } | { kind: 'format' } | CommonOutcome;

export type ClaimOutcome =
  | { kind: 'granted' }
  | { kind: 'format' }
  | { kind: 'signed_out' }
  | CommonOutcome;

function common(result: Exclude<ApiResult<unknown>, { ok: true }>): CommonOutcome {
  if (result.kind === 'offline') return { kind: 'offline' };
  if (result.status === 404 && result.code === 'code_not_accepted') return { kind: 'code_not_accepted' };
  if (result.status === 403 && result.code === 'school_access_inactive') return { kind: 'school_inactive' };
  if (result.status === 403 && result.code === 'class_inactive') return { kind: 'class_inactive' };
  if (result.status === 403 && result.code === 'device_blocked') return { kind: 'device_blocked' };
  if (result.status === 429) {
    return { kind: 'too_many', minutes: Math.max(1, Math.ceil((result.retryAfterSeconds ?? 60) / 60)) };
  }
  return { kind: 'failed' };
}

/** This phone, as join and re-link send it. Null if the device key cannot be made (an app bug). */
async function thisDevice() {
  try {
    const key = await getOrCreateKey(); // the same key on every retry, so the server's per-device limit counts them
    const device = deviceInfo();
    return {
      device_tier: device.ramClass,
      os_major: device.osMajor,
      app_version: Constants.expoConfig?.version ?? '0.0.0',
      public_key: key.publicKey,
    };
  } catch {
    return null;
  }
}

/** The class a code belongs to, shown before the student gives a name (FR-116). */
export type ClassFound = { school: string; class_name: string; grade: number; teachers: string[] };
export type LookUpOutcome = { kind: 'found'; found: ClassFound } | CommonOutcome;

export async function lookUpClass(classCode: string): Promise<LookUpOutcome> {
  const result = await postJson<ClassFound>('/auth/student/class-code', { class_code: classCode });
  return result.ok ? { kind: 'found', found: result.data } : common(result);
}

export async function joinClass(form: JoinForm): Promise<JoinOutcome> {
  const device = await thisDevice();
  if (!device) return { kind: 'failed' };
  const alone = form.classCode === null;
  const { path, body } = joinRequest(form, device);
  const result = await postJson<TokenPair>(path, body);
  if (result.ok) {
    const who = alone ? { nickname: form.nickname, alone } : { nickname: form.nickname, name: form.name, roll: form.rollNumber };
    return { kind: 'joined', session: await saveTokens(result.data, who) };
  }
  if (result.kind === 'problem' && result.status === 422) {
    if (result.code === 'age_out_of_range') return { kind: 'age_stop' };
    const errors = result.errors.filter((e): e is { field: JoinField; code: string } =>
      JOIN_FIELDS.includes(e.field),
    );
    // Errors in fields the student cannot see (device.*) are an app bug, not something to fix by hand.
    return errors.length === result.errors.length && errors.length > 0 ? { kind: 'fields', errors } : { kind: 'failed' };
  }
  return common(result);
}

/** S-29: brings the student's profile to this phone; their sign-in on any other phone stops working. */
export async function relinkProfile(relinkCode: string): Promise<RelinkOutcome> {
  const device = await thisDevice();
  if (!device) return { kind: 'failed' };
  const result = await postJson<TokenPair>('/auth/student/relink', { relink_code: relinkCode, device });
  if (result.ok) return { kind: 'relinked', session: await saveTokens(result.data) };
  if (result.kind === 'problem' && result.status === 422) return { kind: 'format' };
  return common(result);
}

export async function claimSlip(claimCode: string): Promise<ClaimOutcome> {
  const access = await getAccessToken();
  if (!access.ok) return { kind: access.reason === 'offline' ? 'offline' : 'signed_out' };
  const result = await postJson<{ consent_state: 'granted' }>(
    '/consents:claim',
    { claim_code: claimCode },
    { accessToken: access.token },
  );
  if (result.ok) {
    await saveConsentState('granted');
    return { kind: 'granted' };
  }
  if (result.kind === 'problem' && result.status === 422) return { kind: 'format' };
  if (result.kind === 'problem' && result.status === 401) return { kind: 'signed_out' };
  return common(result);
}

/** Does this server let students join with no class code? Offline or unsure: no (the button stays hidden). */
export async function individualOffered(): Promise<boolean> {
  const result = await getJson<{ individual_signup?: boolean }>('/features');
  return result.ok && result.data.individual_signup === true;
}

export type FamilyLinkOutcome =
  | { kind: 'made'; url: string }
  | { kind: 'signed_out' }
  | { kind: 'too_many'; minutes: number }
  | { kind: 'offline' }
  | { kind: 'failed' };

/** A new family link (7 days); it replaces the one sent before. */
export async function makeFamilyLink(): Promise<FamilyLinkOutcome> {
  const access = await getAccessToken();
  if (!access.ok) return { kind: access.reason === 'offline' ? 'offline' : 'signed_out' };
  const result = await postJson<{ url: string }>('/share-links', { scope: 'consent' }, { accessToken: access.token });
  if (result.ok) return { kind: 'made', url: result.data.url };
  if (result.kind === 'problem' && result.status === 401) return { kind: 'signed_out' };
  const other = common(result);
  return other.kind === 'too_many' || other.kind === 'offline' ? other : { kind: 'failed' };
}

/** Has the family said OK on the link? Saves the new state when they have. */
export async function checkFamilyOk(): Promise<'granted' | 'waiting' | 'signed_out' | 'offline' | 'failed'> {
  const access = await getAccessToken();
  if (!access.ok) return access.reason === 'offline' ? 'offline' : 'signed_out';
  const result = await getJson<ConsentRecord[]>('/consents', { accessToken: access.token });
  if (!result.ok) {
    if (result.kind === 'offline') return 'offline';
    return result.kind === 'problem' && result.status === 401 ? 'signed_out' : 'failed';
  }
  if (!familyOkGiven(result.data)) return 'waiting';
  await saveConsentState('granted');
  return 'granted';
}
