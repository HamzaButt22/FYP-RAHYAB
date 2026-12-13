/**
 * Sizes for the hands-on stage. In phone landscape (about 411 dp tall) the header, goal card, tray and
 * footer leave a short stage, and a 150 dp picture (a 166 dp card) used to spill over the goal card and the
 * "press and keep holding" hint. The picture now shrinks to the measured stage, and only drag and paint
 * steps keep the tall tray (they put an item or a palette there).
 */
import type { Mode } from './kinds';

const CARD_EXTRA = 16; // the picture's card is 16 dp bigger than the picture (MiniGameStage st.target)
const STAGE_PAD = 12; // st.stage padding (space.md), top and bottom
const MIN_SIZE = 56;

export function baseTargetSize(kind: string, key: string, big: boolean): number {
  if (kind === 'create') return key === 'bowl' ? 64 : 86;
  return big ? 150 : 84;
}

/** The base size, shrunk so the card fits a stage of `stageHeight` dp (0 = not measured yet). */
export function fitTargetSize(base: number, stageHeight: number): number {
  if (!(stageHeight > 0)) return base;
  const room = Math.floor(stageHeight - 2 * STAGE_PAD - CARD_EXTRA);
  return Math.max(MIN_SIZE, Math.min(base, room));
}

export function trayNeedsRoom(mode: Mode | undefined): boolean {
  return mode === 'drag' || mode === 'paint';
}
