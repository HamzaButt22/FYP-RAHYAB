/**
 * Screen orientation for the game. Valley Explorer plays in landscape by default (wider view of the world,
 * thumbs on both sides); students can switch to portrait with the rotate button in the valley.
 * The app's previous orientation lock is restored when the game closes.
 *
 * expo-screen-orientation is an OPTIONAL package in the Rahyaab app (it is native code: add it with
 * `pnpm add expo-screen-orientation`, then run `pnpm android` once). Without it the game still plays: the
 * phone's own rotation decides, and the layout adapts to whatever the screen is.
 */
import { useEffect, useRef } from 'react';

export type GameOrientation = 'landscape' | 'portrait';

interface ScreenOrientationModule {
  OrientationLock: { LANDSCAPE: unknown; PORTRAIT_UP: unknown; DEFAULT: unknown };
  lockAsync(lock: unknown): Promise<void>;
  getOrientationLockAsync(): Promise<unknown>;
}

function load(): ScreenOrientationModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require('expo-screen-orientation') as ScreenOrientationModule;
    return m && typeof m.lockAsync === 'function' ? m : null;
  } catch {
    return null; // not installed (or no native module in this build)
  }
}

export function useGameOrientation(mode: GameOrientation) {
  const previous = useRef<unknown>(null);
  useEffect(() => {
    const so = load();
    if (!so) return;
    let alive = true;
    so.getOrientationLockAsync()
      .then((l) => { if (alive && previous.current === null) previous.current = l; })
      .catch(() => {});
    return () => {
      alive = false;
      so.lockAsync(previous.current ?? so.OrientationLock.DEFAULT).catch(() => {});
    };
  }, []);
  useEffect(() => {
    // not supported everywhere; the layout adapts to whatever the screen is
    const so = load();
    if (!so) return;
    so.lockAsync(mode === 'landscape' ? so.OrientationLock.LANDSCAPE : so.OrientationLock.PORTRAIT_UP).catch(() => {});
  }, [mode]);
}
