// Optional native packages (expo-audio, expo-haptics). They are native code, so a build made before they were
// installed does not have them; loading them lazily keeps the rest of the app (and the game, silently) working.
// `pnpm add expo-audio expo-haptics` then `pnpm android` once turns them on.

export interface PlayerLike {
  volume: number;
  loop: boolean;
  play(): void;
  pause(): void;
  replace(src: unknown): void;
  seekTo(s: number): Promise<void>;
  /** Frees the native player. */
  remove(): void;
}
export interface AudioModule {
  createAudioPlayer(src: unknown): PlayerLike;
  setAudioModeAsync(mode: Record<string, unknown>): Promise<void>;
}
export interface HapticsModule {
  impactAsync(style: unknown): Promise<void>;
  selectionAsync(): Promise<void>;
  notificationAsync(type: unknown): Promise<void>;
  ImpactFeedbackStyle: { Light: unknown };
  NotificationFeedbackType: { Success: unknown; Warning: unknown };
}

function opt<T>(load: () => unknown, ok: (m: T) => boolean): T | null {
  try {
    const m = load() as T;
    return m && ok(m) ? m : null;
  } catch {
    return null;
  }
}

/* eslint-disable @typescript-eslint/no-require-imports */
export const loadAudio = (): AudioModule | null =>
  opt<AudioModule>(() => require('expo-audio'), (m) => typeof m.createAudioPlayer === 'function');
export const loadHaptics = (): HapticsModule | null =>
  opt<HapticsModule>(() => require('expo-haptics'), (m) => typeof m.impactAsync === 'function');
