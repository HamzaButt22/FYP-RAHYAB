// What the phone's back button does in Naya Shehar (FR-15): pause during play, resume from the pause screen,
// step back through the intro screens, and leave (the game has already saved) from the first one.
import type { Route } from './shehar/nav.tsx';

export type BackAction = 'pause' | 'back' | 'leave';

export function backAction(stack: readonly Route[]): BackAction {
  const top = stack[stack.length - 1];
  if (top === '/play') return 'pause';
  if (top === '/pause' || stack.length > 1) return 'back';
  return 'leave';
}
