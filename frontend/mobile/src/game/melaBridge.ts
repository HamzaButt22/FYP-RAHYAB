// Apna Mela -> the app's event contract. Pure TypeScript: tested with `pnpm test`.
//
// Mela records its own answers in its own save files. The app's server reads only the agreed envelope events,
// so each confirmed forced choice is turned into `choice_made { pair, picked }` events, one per option passed
// over (picks.ts), the same way as Valley Explorer:
//
//   stall   which of the stalls still open on the map the student walked to  ->  item 'mela_stall'
//   what    which of the three answers on a "What would you do?" card         ->  item 'mela_what'
//
// Not sent, on purpose: the "how much did you love it" hearts (a rating, not a choice), the Big Five "how"
// cards and diary answers (research notes: the app does not collect them, so the game is started with them
// off and saves none), the nickname and the avatar.

import type { GameEvent } from './contract.ts';
import { isRiasec, pairsFromPick } from './picks.ts';
import type { SessionEvent } from './mela/logic/session.ts';

export const MELA_ITEMS = { stall: 'mela_stall', what: 'mela_what' } as const;

/** Every item id this bridge can send, as the server must list them. */
export const melaItemIds = (): string[] => Object.values(MELA_ITEMS);

export function melaToGameEvents(e: SessionEvent): GameEvent[] {
  if (!isRiasec(e.picked)) return [];
  const offered = e.offered.filter(isRiasec);
  const itemId = e.kind === 'stall' ? MELA_ITEMS.stall : MELA_ITEMS.what;
  return pairsFromPick(e.picked, offered).map(({ pair }) => ({
    type: 'choice_made' as const,
    itemId,
    data: { pair, picked: e.picked, day: e.day },
  }));
}
