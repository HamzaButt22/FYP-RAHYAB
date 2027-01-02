// "Restart this game?" (FR-117): says what is lost and what is kept before anything changes. Cancel, the back
// button and a tap outside all keep the progress.

import type { TFunction } from 'i18next';

import type { GameId } from '@/game/status';
import { showDialog } from './dialog';
import { gameOf } from './GameBanner';

export function confirmRestart(t: TFunction, game: GameId, onRestart: () => void): void {
  const name = t(`home.games.${gameOf(game)}.name`);
  showDialog(
    t('games.restartTitle', { name }),
    t('games.restartBody', { name }),
    [
      { text: t('games.keep'), style: 'cancel' },
      { text: t('games.restart'), style: 'destructive', onPress: onRestart },
    ],
  );
}
