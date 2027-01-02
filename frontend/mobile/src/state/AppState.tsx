// What the navigation needs to know: the profiles on this phone (FR-07, S-19), who is playing now, whether
// they finished onboarding, and whether they still need a PIN. The interface is English only and always left
// to right (ADR-0016).

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nManager } from 'react-native';
import { reloadAppAsync } from 'expo';

import { deleteKey, randomHex } from '../../modules/device-key';
import { scopeFor } from '../game/localStore';
import { KEEP_UNCONSENTED_MS } from '../sync/outbox';
import { getKv, getOutbox, syncNow } from '../sync/runtime';
import { MAX_TRIES, checkPin, makePin, pinRequired, type PinRecord, type PinState } from './pin';
import { localPrefixes, needsChooser, type ProfileEntry, type Registry } from './profiles';
import {
  activate,
  clearAllSessions,
  forgetProfile,
  loadRegistry,
  loadSession,
  saveConsentState,
  updateProfile,
  type Session,
} from './session';

/** Per profile: no PIN yet, a PIN, or locked after too many wrong tries (only a re-link code opens it, FR-12). */
export type PinStatus = 'none' | 'set' | 'locked';
export type UnlockResult = { ok: true } | { ok: false; locked: boolean; triesLeft: number };

interface AppState {
  ready: boolean;
  session: Session | null;
  profiles: ProfileEntry[];
  pins: Record<string, PinStatus>;
  onboardingDone: boolean;
  /** Two or more profiles share the phone and the one playing has no PIN yet: it must set one first. */
  needsPin: boolean;
  /** After joining or re-linking (FR-12): this student plays now, without a PIN until they make one. */
  signedIn: (session: Session) => Promise<void>;
  consentGranted: () => Promise<void>;
  finishOnboarding: () => Promise<void>;
  unlock: (studentId: string, pin: string) => Promise<UnlockResult>;
  setPin: (pin: string) => Promise<void>;
  /** Signing out, "Switch student" and "Add a student": nobody plays until "Who's playing?" or joining picks someone.
   * The profile stays on the phone and opens again with its PIN; no re-link code is needed. */
  lock: () => Promise<void>;
  /** Deletes the profile playing now and everything it kept on the phone; only a re-link code brings it back.
   * 'offline': its answers are not sent yet, so nothing is removed. */
  removeFromPhone: () => Promise<'done' | 'offline'>;
  /** Development builds only: forget every profile and the device key, and start again at S-02. */
  resetOnboarding: () => Promise<void>;
}

const AppStateContext = createContext<AppState | null>(null);

const pinKey = (id: string) => `pin:${id}`;
const failsKey = (id: string) => `pinFails:${id}`;

async function readPins(list: ProfileEntry[]): Promise<Record<string, PinStatus>> {
  const kv = await getKv();
  return Object.fromEntries(
    list.map((p) => {
      if (!kv.get<PinRecord>(pinKey(p.studentId))) return [p.studentId, 'none'];
      const fails = kv.get<PinState>(failsKey(p.studentId))?.fails ?? 0;
      return [p.studentId, fails >= MAX_TRIES ? 'locked' : 'set'];
    }),
  );
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [registry, setRegistry] = useState<Registry>({ active: null, list: [] });
  const [pins, setPins] = useState<Record<string, PinStatus>>({});
  const [failure, setFailure] = useState<Error | null>(null);

  const refresh = useCallback(async (): Promise<Registry> => {
    const reg = await loadRegistry();
    setRegistry(reg);
    setPins(await readPins(reg.list));
    return reg;
  }, []);

  useEffect(() => {
    (async () => {
      // Android keeps the layout direction across launches (and follows a right-to-left phone language
      // unless told not to). The interface is left to right only, so repair it once if needed.
      if (I18nManager.isRTL) {
        I18nManager.allowRTL(false);
        I18nManager.forceRTL(false);
        await reloadAppAsync('Layout direction set to left to right');
        return;
      }
      let reg = await loadRegistry();
      const found = await readPins(reg.list);
      // Before consent nothing leaves the phone and old events go (FR-05). The open profile is also tidied
      // every 15 minutes (sync/runtime.ts); the others are tidied here, at each start.
      const outbox = await getOutbox();
      for (const p of reg.list) {
        if (p.consentState !== 'granted') outbox.dropQueuedBefore(Date.now() - KEEP_UNCONSENTED_MS, p.studentId);
      }
      // A shared phone, or a profile with a PIN, starts at "Who's playing?" (S-19).
      if (needsChooser(reg, (id) => found[id] !== 'none')) reg = await activate(null);
      setRegistry(reg);
      setPins(found);
      setSession(await loadSession());
      setReady(true);
    })().catch((e: unknown) => setFailure(e instanceof Error ? e : new Error(String(e))));
  }, []);
  // The phone's storage could not be opened: the root error page (app/_layout.tsx) offers to try again. Without
  // this the app stayed on its splash screen for ever.
  if (failure) throw failure;

  const signedIn = useCallback(
    async (next: Session) => {
      // A new sign-in without consent always goes through S-04 (relink.tsx finishes onboarding first when the
      // family has already said OK).
      if (next.consentState !== 'granted') await updateProfile(next.studentId, { onboarded: false });
      // A re-link (FR-12) is how a forgotten or locked PIN is replaced: the student makes a new one.
      const kv = await getKv();
      kv.remove(pinKey(next.studentId));
      kv.remove(failsKey(next.studentId));
      await refresh();
      setSession(next);
    },
    [refresh],
  );

  const consentGranted = useCallback(async () => {
    await saveConsentState('granted');
    await refresh();
    setSession((s) => (s ? { ...s, consentState: 'granted' } : s));
  }, [refresh]);

  const finishOnboarding = useCallback(async () => {
    const reg = await loadRegistry();
    if (reg.active) await updateProfile(reg.active, { onboarded: true });
    await refresh();
  }, [refresh]);

  const unlock = useCallback(
    async (studentId: string, pin: string): Promise<UnlockResult> => {
      const kv = await getKv();
      const record = kv.get<PinRecord>(pinKey(studentId));
      if (record) {
        const tried = checkPin(record, pin, kv.get<PinState>(failsKey(studentId)) ?? { fails: 0 });
        kv.set(failsKey(studentId), tried.state); // kept on the phone, so restarting never resets the count
        if (!tried.ok) {
          if (tried.locked) setPins((p) => ({ ...p, [studentId]: 'locked' }));
          return { ok: false, locked: tried.locked, triesLeft: MAX_TRIES - tried.state.fails };
        }
      }
      setRegistry(await activate(studentId));
      setSession(await loadSession());
      return { ok: true };
    },
    [],
  );

  const setPin = useCallback(
    async (pin: string) => {
      if (!session) return;
      const kv = await getKv();
      kv.setMany([
        [pinKey(session.studentId), makePin(pin, randomHex(16))],
        [failsKey(session.studentId), { fails: 0 }],
      ]);
      setPins((p) => ({ ...p, [session.studentId]: 'set' }));
    },
    [session],
  );

  const lock = useCallback(async () => {
    // Best effort: answers that are not sent now wait on the phone until this student is back.
    if (session?.consentState === 'granted') void syncNow().catch(() => undefined);
    setRegistry(await activate(null));
    setSession(null);
  }, [session?.consentState]);

  const removeFromPhone = useCallback(
    async (): Promise<'done' | 'offline'> => {
      if (!session) return 'done';
      const id = session.studentId;
      const outbox = await getOutbox();
      // Played answers are sent first. Before consent nothing may leave the phone, so they are simply removed.
      if (session.consentState === 'granted') {
        await syncNow().catch(() => undefined);
        if (outbox.counts().queued > 0) return 'offline';
      }
      const kv = await getKv();
      for (const prefix of localPrefixes(id, scopeFor(id))) kv.deletePrefix(prefix);
      outbox.deleteFor(id);
      await forgetProfile(id);
      await refresh();
      setSession(null);
      return 'done';
    },
    [session, refresh],
  );

  const resetOnboarding = useCallback(async () => {
    const kv = await getKv();
    const outbox = await getOutbox();
    for (const p of (await loadRegistry()).list) {
      for (const prefix of localPrefixes(p.studentId, scopeFor(p.studentId))) kv.deletePrefix(prefix);
      outbox.deleteFor(p.studentId);
    }
    await clearAllSessions();
    await deleteKey().catch(() => undefined);
    await refresh();
    setSession(null);
  }, [refresh]);

  const entry = registry.list.find((p) => p.studentId === session?.studentId);
  const onboardingDone = !!entry?.onboarded;
  const needsPin = !!session && pinRequired(registry.list.length) && pins[session.studentId] !== 'set';

  const value = useMemo(
    () => ({
      ready,
      session,
      profiles: registry.list,
      pins,
      onboardingDone,
      needsPin,
      signedIn,
      consentGranted,
      finishOnboarding,
      unlock,
      setPin,
      lock,
      removeFromPhone,
      resetOnboarding,
    }),
    [ready, session, registry.list, pins, onboardingDone, needsPin, signedIn, consentGranted, finishOnboarding,
      unlock, setPin, lock, removeFromPhone, resetOnboarding],
  );
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppState {
  const state = useContext(AppStateContext);
  if (!state) throw new Error('useAppState must be used inside AppStateProvider');
  return state;
}
