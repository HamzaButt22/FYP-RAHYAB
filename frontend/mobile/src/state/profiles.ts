// The profiles on a shared phone (FR-07, S-19): who has signed in here, who is playing now, and which local
// data belongs to whom. Each profile is its own student with its own tokens (one device key for the phone,
// ADR-0011). The list itself lives in the Keystore-backed secure store (session.ts); everything a profile keeps
// in the encrypted local database is under the prefixes below, so signing out removes exactly that.
// Pure, tested with `pnpm test` (profiles.test.ts).

import type { ConsentState } from './session';

export type ProfileEntry = {
  studentId: string;
  /** Shown on "Who's playing?" (the design's S-19); a pseudonym, never a real name (ADR-0011). */
  nickname: string;
  consentState: ConsentState;
  /** Finished onboarding (the family slip screen, S-04). */
  onboarded: boolean;
  /** Joined with no class code: the family says OK through a family link instead of a paper slip. */
  alone?: boolean;
};

/** `active`: the profile playing now, or the last one (the app still asks for its PIN at start). */
export type Registry = { active: string | null; list: ProfileEntry[] };

export const EMPTY: Registry = { active: null, list: [] };

export function upsertProfile(reg: Registry, entry: ProfileEntry, activate = true): Registry {
  const at = reg.list.findIndex((p) => p.studentId === entry.studentId);
  const list = at < 0 ? [...reg.list, entry] : reg.list.map((p, i) => (i === at ? entry : p));
  return { active: activate ? entry.studentId : reg.active, list };
}

export function removeProfile(reg: Registry, studentId: string): Registry {
  return {
    active: reg.active === studentId ? null : reg.active,
    list: reg.list.filter((p) => p.studentId !== studentId),
  };
}

/** At start, "Who's playing?" asks first when the phone has two profiles, or one with a PIN. */
export function needsChooser(reg: Registry, hasPin: (studentId: string) => boolean): boolean {
  return reg.list.length >= 2 || reg.list.some((p) => hasPin(p.studentId));
}

/** Every key prefix one profile writes in the local database (`scope` is localStore.scopeFor(studentId)). */
export function localPrefixes(studentId: string, scope: string): string[] {
  return [
    `progress:${studentId}`,
    `module:${studentId}:`,
    `journal:${studentId}`,
    `profile:${studentId}`,
    `settings:${studentId}`,
    `pin:${studentId}`,
    `pinFails:${studentId}`,
    `valley:${scope}:`,
    `mela:${scope}:`,
    `shehar:${scope}:`,
    `course_inputs:${studentId}`,
    `course_prefs:${studentId}`,
    `labs:${studentId}`,
    `checks:${studentId}`,
    `my_courses:${studentId}`,
    `school_courses:${studentId}`,
    `values:${studentId}`,
    `puzzles:${studentId}`,
    `blueprint_seen:${studentId}`,
  ];
}
