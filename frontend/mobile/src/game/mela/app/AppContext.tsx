/**
 * The app controller: current screen, overlay stack, toasts, effects, audio, settings, session and the flow
 * rules (which screen comes next). Port of the desktop core/app.py + systems/flow.py.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { withOverlay } from '../logic/overlays.ts';
import { content, type Line } from '../logic/content.ts';
import { Session, type SessionEvent } from '../logic/session.ts';
import { Saves, type KV } from '../logic/storage.ts';
import type { RiasecReport } from '../logic/riasec.ts';
import { AudioManager } from './audio.ts';
import { loadHaptics } from './native.ts';
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from './settings.ts';

const Haptics = loadHaptics(); // null when expo-haptics is not in this build

/** How the Rahyaab app drives the game (see src/game/modules/melaGame.tsx). */
export interface MelaHost {
  /** Encrypted, per-student string store (never AsyncStorage). */
  store: KV;
  /** The last day this step plays; the game hands control back when the next day would start. */
  stopAfterDay: number;
  /** Every choice the student makes (the app turns them into events for the result system). */
  onEvent?: (e: SessionEvent) => void;
  /** The student reached the end of this step. `finished` is true after day 5's closing scene. */
  onStepComplete: (info: { day: number; finished: boolean }) => void;
  /** The student left the game (Back / "Save & leave"); progress is already saved. */
  onExit: () => void;
  /** The app's accessibility settings (FR-97): the game starts with them over its own saved ones. */
  appSettings?: Partial<Settings>;
  /** What the app calls the student; the characters use it and the game asks for no nickname. */
  playerName?: string;
  /** The app's game menu (restart or skip), when the app gives one. */
  onMenu?: () => void;
}

export type ScreenSpec =
  | { name: 'menu' }
  | { name: 'beforeStart' }
  | { name: 'avatar'; consent: boolean }
  | { name: 'story' }
  | { name: 'dayIntro' }
  | { name: 'dialogue'; lines: Line[]; bg: string; onDone: () => void; music?: string; crowd?: boolean; gameplay?: boolean }
  | { name: 'map' }
  | { name: 'stall' }
  | { name: 'what'; id: string }
  | { name: 'loved'; id: string }
  | { name: 'how'; id: string }
  | { name: 'diary' }
  | { name: 'summary' }
  | { name: 'reveal' }
  | { name: 'results'; first?: boolean }
  | { name: 'ending' }
  | { name: 'handoff' };

export interface ConfirmSpec {
  name: 'confirm'; title: string; body: string; yes: string; onYes: () => void; no?: string; danger?: boolean; delay?: number; onNo?: () => void;
}
export type OverlaySpec =
  | { name: 'pause' }
  | { name: 'settings' }
  | { name: 'howto' }
  | { name: 'about' }
  | ConfirmSpec
  | { name: 'stallSelect'; pre?: string | null }
  | { name: 'visitComplete' }
  | { name: 'board' }
  | { name: 'diaryPages' }
  | { name: 'explain'; rep: RiasecReport }
  | { name: 'saveError' };

export type Keyed<T> = T & { key: number };
export type FxKind = 'confetti' | 'sparkle' | 'firework';
export interface FxBurst { id: number; kind: FxKind; x: number; y: number; n: number }
export interface Toast { id: number; text: string; color: string; dur: number }

export interface App {
  ready: boolean;
  screen: Keyed<ScreenSpec>;
  overlays: Keyed<OverlaySpec>[];
  toasts: Toast[];
  bursts: FxBurst[];
  settings: Settings;
  session: Session;
  saves: Saves;
  audio: AudioManager;
  rev: number;
  init(): Promise<void>;
  replace(s: ScreenSpec): void;
  push(o: OverlaySpec): void;
  pop(key?: number): void;
  clearOverlays(): void;
  toast(text: string, color?: string, dur?: number): void;
  dropToast(id: number): void;
  fx(kind: FxKind, x: number, y: number, n?: number): void;
  dropFx(id: number): void;
  sfx(name: string, vol?: number): void;
  haptic(kind: 'tap' | 'select' | 'success' | 'warn'): void;
  setSettings(p: Partial<Settings>): void;
  resetSettings(): void;
  refresh(): void;
  route(): void;
  afterStep(visitsBefore: number): void;
  toMenu(): void;
  /** The app's game menu (restart or skip); null when there is none. */
  appMenu: (() => void) | null;
  lines(raw: Line[]): Line[];
  continueGame(): void;
}

const Ctx = createContext<App | null>(null);
export const useApp = (): App => {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider missing');
  return v;
};

let keyCounter = 1;
const nextKey = () => keyCounter++;

export function AppProvider({ host, children }: { host: MelaHost; children: React.ReactNode }) {
  const hostRef = useRef(host);
  useEffect(() => {
    hostRef.current = host;
  }, [host]);
  const handedOff = useRef(false);
  const savesRef = useRef<Saves>(new Saves(host.store));
  const sessionRef = useRef<Session>(null as unknown as Session);
  if (!sessionRef.current) {
    sessionRef.current = new Session(content, savesRef.current);
    sessionRef.current.playerName = host.playerName?.trim() ?? '';
    sessionRef.current.onEvent = (e) => hostRef.current.onEvent?.(e);
  }
  const settingsRef = useRef<Settings>({ ...DEFAULT_SETTINGS });
  const audioRef = useRef<AudioManager | null>(null);
  if (!audioRef.current) audioRef.current = new AudioManager(() => settingsRef.current);

  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Keyed<ScreenSpec>>({ name: 'menu', key: 0 });
  const [overlays, setOverlays] = useState<Keyed<OverlaySpec>[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bursts, setBursts] = useState<FxBurst[]>([]);
  const [settings, setSettingsState] = useState<Settings>(settingsRef.current);
  const [rev, setRev] = useState(0);

  const app = useRef<App>(null as unknown as App);

  const sfx = useCallback((name: string, vol = 1) => audioRef.current?.play(name, vol), []);
  const haptic = useCallback((kind: 'tap' | 'select' | 'success' | 'warn') => {
    if (!settingsRef.current.haptics || !Haptics) return;
    try {
      if (kind === 'tap') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      else if (kind === 'select') Haptics.selectionAsync().catch(() => undefined);
      else if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    } catch {
      /* not supported on this platform */
    }
  }, []);

  const replace = useCallback((s: ScreenSpec) => setScreen({ ...s, key: nextKey() } as Keyed<ScreenSpec>), []);
  const push = useCallback((o: OverlaySpec) => setOverlays((xs) => withOverlay(xs, { ...o, key: nextKey() } as Keyed<OverlaySpec>)), []);
  const pop = useCallback((key?: number) => setOverlays((xs) => (key === undefined ? xs.slice(0, -1) : xs.filter((x) => x.key !== key))), []);
  const clearOverlays = useCallback(() => setOverlays([]), []);
  const toast = useCallback((text: string, color = 'teal', dur = 2.2) => {
    setToasts((xs) => [...xs.slice(-2), { id: nextKey(), text, color, dur }]);
  }, []);
  const dropToast = useCallback((id: number) => setToasts((xs) => xs.filter((t) => t.id !== id)), []);
  const fx = useCallback((kind: FxKind, x: number, y: number, n = 20) => {
    if (settingsRef.current.reduce_motion) return;
    setBursts((xs) => [...xs.slice(-5), { id: nextKey(), kind, x, y, n }]);
  }, []);
  const dropFx = useCallback((id: number) => setBursts((xs) => xs.filter((b) => b.id !== id)), []);
  const refresh = useCallback(() => setRev((r) => r + 1), []);

  const setSettings = useCallback((p: Partial<Settings>) => {
    settingsRef.current = sanitizeSettings({ ...settingsRef.current, ...p });
    setSettingsState(settingsRef.current);
    savesRef.current.save('settings', settingsRef.current);
    audioRef.current?.apply();
  }, []);
  const resetSettings = useCallback(() => {
    settingsRef.current = { ...DEFAULT_SETTINGS };
    setSettingsState(settingsRef.current);
    audioRef.current?.apply();
  }, []);

  const lines = useCallback((raw: Line[]) => {
    const s = sessionRef.current;
    const name = s.active ? s.name : 'Volunteer';
    return raw.map((l) => ({ ...l, text: l.text.split('{name}').join(name) }));
  }, []);

  /** Tell the host this step is over, once; the host then closes the game. */
  const handOff = useCallback((finished: boolean) => {
    if (handedOff.current) return;
    handedOff.current = true;
    const day = sessionRef.current.day;
    replace({ name: 'handoff' });
    hostRef.current.onStepComplete({ day: finished ? 5 : Math.max(0, day - 1), finished });
  }, [replace]);

  /** Decide which screen to show from the saved progress pointer (GAME_FLOW.md). */
  const route = useCallback(() => {
    const s = sessionRef.current;
    refresh();
    if (!s.active) {
      // No game yet for this student: straight to choosing a volunteer (no research consent: nothing but the
      // interest choices is kept, and those leave the phone only through the app's own outbox).
      replace({ name: 'avatar', consent: false });
      return;
    }
    const ph = s.phase;
    // The step's days are done (or the whole game is): hand control back to the week loop.
    if (ph === 'results' || ph === 'done') { handOff(true); return; }
    if (ph === 'morning' && s.day > hostRef.current.stopAfterDay) { handOff(false); return; }
    if (ph === 'story') replace({ name: 'story' });
    else if (ph === 'morning') replace({ name: 'dayIntro' });
    else if (ph === 'map') replace({ name: 'map' });
    else if (ph === 'visit') {
      const step = s.currentStep();
      if (!step) replace({ name: 'map' });
      else if (!s.progress.arrived && s.progress.step === 0 && step[0] === 'what') replace({ name: 'stall' });
      else replace({ name: step[0], id: step[1] } as ScreenSpec);
    } else if (ph === 'diary') {
      if (s.progress.diary_index === 0) {
        replace({
          name: 'dialogue', lines: lines(content.dialogues.days[String(s.day)].evening), bg: 'backgrounds/bg_mela_night',
          music: 'mus_diary_night', gameplay: true, onDone: () => replace({ name: 'diary' }),
        });
      } else replace({ name: 'diary' });
    } else if (ph === 'summary') replace({ name: 'summary' });
    else if (ph === 'finale') {
      replace({
        name: 'dialogue', lines: lines(content.dialogues.closing), bg: 'backgrounds/bg_mela_night', music: 'mus_mela_day5',
        crowd: true, gameplay: true, onDone: () => { sessionRef.current.finaleDone(); handOff(true); },
      });
    } else replace({ name: 'results' });
  }, [lines, refresh, replace, handOff]);

  /** Called by card screens after a confirmed answer. */
  const afterStep = useCallback((visitsBefore: number) => {
    const s = sessionRef.current;
    refresh();
    if (s.progress.stalls_today.length > visitsBefore) push({ name: 'visitComplete' });
    else {
      const step = s.currentStep();
      if (step) replace({ name: step[0], id: step[1] } as ScreenSpec);
      else route();
    }
  }, [push, refresh, replace, route]);

  /** "Save & leave": progress is already stored; the host closes the game. The session stays open: the screen
   * underneath is still drawn until the host takes the game away, and it reads the session (closing it here
   * crashed the game with "Cannot read property 'progress' of null"). */
  const toMenu = useCallback(() => {
    hostRef.current.onExit();
  }, []);

  const continueGame = useCallback(() => {
    try {
      if (sessionRef.current.load()) route();
    } catch {
      push({ name: 'saveError' });
    }
  }, [push, route]);

  const init = useCallback(async () => {
    try {
      try {
        await savesRef.current.init();
      } catch {
        push({ name: 'saveError' }); // the phone's storage did not answer: say so, never a blank screen
        return;
      }
      try {
        settingsRef.current = sanitizeSettings({
          ...(savesRef.current.load('settings') as object | null),
          ...hostRef.current.appSettings,
        });
      } catch {
        settingsRef.current = { ...DEFAULT_SETTINGS };
      }
      setSettingsState(settingsRef.current);
      audioRef.current?.apply();
      // Continue this student's game, or start one.
      try {
        if (sessionRef.current.load()) route();
        else replace({ name: 'avatar', consent: false });
      } catch {
        push({ name: 'saveError' });
      }
    } finally {
      setReady(true);
    }
  }, [push, replace, route]);

  const value = useMemo<App>(() => ({
    ready, screen, overlays, toasts, bursts, settings, rev,
    session: sessionRef.current, saves: savesRef.current, audio: audioRef.current as AudioManager,
    init, replace, push, pop, clearOverlays, toast, dropToast, fx, dropFx, sfx, haptic, setSettings, resetSettings,
    refresh, route, afterStep, toMenu, appMenu: host.onMenu ?? null, lines, continueGame,
  }), [ready, screen, overlays, toasts, bursts, settings, rev, init, replace, push, pop, clearOverlays, toast, dropToast, fx,
    dropFx, sfx, haptic, setSettings, resetSettings, refresh, route, afterStep, toMenu, host.onMenu, lines, continueGame]);
  app.current = value;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
