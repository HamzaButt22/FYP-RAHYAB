// The three games for a screen: read from this phone each time the screen opens, then checked with the server
// (which also brings back what was finished on another phone). One student's progress only, by student id.

import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getKv } from '../sync/runtime';
import { restart } from './gameActions';
import { syncGames } from './gameApi';
import { ACTIVE_PLAN, loadProgress } from './progress';
import { gameStates, type GameId, type GameState } from './status';

export function useGames(studentId: string, consented: boolean) {
  const [games, setGames] = useState<GameState[] | null>(null);

  const read = useCallback(async () => {
    const kv = await getKv();
    setGames(gameStates(kv, studentId, ACTIVE_PLAN, loadProgress(kv, studentId)));
  }, [studentId]);

  const refresh = useCallback(() => {
    void read()
      .then(() => syncGames(studentId, consented))
      .then(read)
      .catch(() => undefined);
  }, [read, studentId, consented]);
  useFocusEffect(refresh);

  const restartGame = useCallback(
    (game: GameId) => {
      void getKv()
        .then((kv) => restart(kv, studentId, ACTIVE_PLAN, loadProgress(kv, studentId), game, Date.now()))
        .then(refresh)
        .catch(() => undefined);
    },
    [studentId, refresh],
  );
  return { games, restartGame };
}
