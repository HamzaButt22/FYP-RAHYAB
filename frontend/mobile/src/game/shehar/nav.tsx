// Rahyaab: Naya Shehar was written for Expo Router (one file per screen). Inside the app it is one game module
// on one screen, so this gives its screens the small part of the router API they use (push, replace, back,
// canGoBack, dismissAll), moving between the screens the module hosts (modules/nayaShehar.tsx). A route the
// module does not host (the game's own town, menu or results) means "this part is over": the host decides.
import { createContext, useContext } from 'react';

import type { GameMenu } from '../contract.ts';

export type Route = '/welcome' | '/intro' | '/avatar' | '/play' | '/pause' | (string & {});

export interface Nav {
  push(route: Route): void;
  replace(route: Route): void;
  back(): void;
  canGoBack(): boolean;
  dismissAll(): void;
  /** The app's controls for this game (how to play, restart, skip); missing when there are none. */
  appMenu?: GameMenu;
}

export const NavContext = createContext<Nav | null>(null);

export function useRouter(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('Naya Shehar screen outside its host');
  return nav;
}
