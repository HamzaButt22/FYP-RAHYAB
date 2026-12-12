/**
 * Screen orientation for the game. Valley Explorer plays in landscape by default (wider view of the world,
 * thumbs on both sides); students can switch to portrait with the rotate button in the valley.
 * The app's own orientation comes back when the last game closes.
 *
 * expo-screen-orientation is an OPTIONAL package in the Rahyaab app (it is native code: add it with
 * `pnpm add expo-screen-orientation`, then run `pnpm android` once). Without it the game still plays: the
 * phone's own rotation decides, and the layout adapts to whatever the screen is.
 */
import { useEffect, useState } from 'react';

export type GameOrientation = 'landscape' | 'portrait';

interface ScreenOrientationModule {
  OrientationLock: { LANDSCAPE: unknown; PORTRAIT_UP: unknown; DEFAULT: unknown };
  lockAsync(lock: unknown): Promise<void>;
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

/** The lock the phone should have: the newest open game's mode, or the app's own (DEFAULT) when none is open. */
export function lockFor<L>(modes: GameOrientation[], locks: { LANDSCAPE: L; PORTRAIT_UP: L; DEFAULT: L }): L {
  const top = modes[modes.length - 1];
  return !top ? locks.DEFAULT : top === 'landscape' ? locks.LANDSCAPE : locks.PORTRAIT_UP;
}

// One record of every open game and one queue of lock calls, so a game closing while the next one opens can
// never leave the next unlocked or the app stuck in landscape (AUDIT-5A-006). app.json's orientation is
// "default" and nothing else locks, so DEFAULT is the right lock outside games.
const active = new Map<symbol, GameOrientation>();
let queue: Promise<void> = Promise.resolve();

function applyLock() {
  const so = load();
  if (!so) return; // not supported everywhere; the layout adapts to whatever the screen is
  const target = lockFor([...active.values()], so.OrientationLock);
  queue = queue.then(() => so.lockAsync(target)).catch(() => {});
}

export function useGameOrientation(mode: GameOrientation) {
  const [id] = useState(() => Symbol('game'));
  useEffect(() => {
    active.set(id, mode);
    applyLock();
  }, [id, mode]);
  useEffect(
    () => () => {
      active.delete(id);
      applyLock();
    },
    [id],
  );
}
