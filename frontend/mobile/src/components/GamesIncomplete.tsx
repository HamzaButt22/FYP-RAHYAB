// "Your activities are not completed yet." (FR-119): shown instead of paths while a game is unfinished or
// skipped, on the completion screen and on Results. When every game is finished but the phone still has
// answers to send, it says that instead.

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useGames } from '@/game/useGames';
import { space } from '@/theme/tokens';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { GamesCard } from './GamesCard';

interface Props {
  studentId: string;
  consented: boolean;
  /** Every game is finished, but some answers have not reached the server. */
  waiting?: boolean;
  onRetry?: () => void;
}

export function GamesIncomplete({ studentId, consented, waiting = false, onRetry }: Props) {
  const { t } = useTranslation();
  const { games, restartGame } = useGames(studentId, consented);
  return (
    <View style={styles.column}>
      {waiting ? (
        <EmptyState
          title={t('games.waitingTitle')}
          body={t('games.waitingBody')}
          action={onRetry ? { label: t('results.retry'), onPress: onRetry } : undefined}
        />
      ) : (
        <EmptyState title={t('games.incomplete')} />
      )}
      {games ? <GamesCard games={games} onRestart={restartGame} replace /> : null}
      <Button kind="text" label={t('play.backHome')} onPress={() => router.replace('/home')} />
    </View>
  );
}

const styles = StyleSheet.create({ column: { gap: space[4] } });
