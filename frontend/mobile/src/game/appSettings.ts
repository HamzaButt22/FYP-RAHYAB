// The app's accessibility settings (FR-97) as each full game takes them. The student sets them once under
// You → Accessibility; each game starts with them, and its own settings menu can still change them while it
// runs. A setting the host does not send (the game lab, or a 2.1.0 host) leaves the game's own value alone.
// Pure, tested with `pnpm test` (appSettings.test.ts).

import type { GameContext } from './contract.ts';
import type { Settings as MelaSettings } from './mela/app/settings.ts';
import type { Settings as SheharSettings } from './shehar/game/engine/saveGame.ts';

/** The games have three text sizes (100, 115, 130%): the nearest one not above the app's size. */
export function gameTextScale(appScale: number | undefined): 1 | 1.15 | 1.3 {
  if (!appScale || appScale < 1.25) return 1;
  return appScale < 1.5 ? 1.15 : 1.3;
}

export function melaSettings(c: GameContext): Partial<MelaSettings> {
  const out: Partial<MelaSettings> = { reduce_motion: c.reducedMotion };
  if (c.haptics !== undefined) out.haptics = c.haptics;
  if (c.sound !== undefined) {
    out.music_on = c.sound;
    out.sfx_on = c.sound;
  }
  if (c.highContrast !== undefined) out.high_contrast = c.highContrast;
  if (c.textScale !== undefined) out.text_scale = gameTextScale(c.textScale);
  return out;
}

export function sheharSettings(c: GameContext): Partial<SheharSettings> {
  const out: Partial<SheharSettings> = { accessibleMode: c.a11yMode, reducedMotion: c.reducedMotion ? 'on' : 'system' };
  if (c.haptics !== undefined) out.haptics = c.haptics;
  if (c.sound !== undefined) out.sound = c.sound;
  if (c.textScale !== undefined) out.textScale = gameTextScale(c.textScale);
  return out;
}
