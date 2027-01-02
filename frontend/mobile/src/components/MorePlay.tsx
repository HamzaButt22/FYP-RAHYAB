// "Not sure about you yet" (FR-51): every game is finished, but the answers show no clear pattern, so there is no
// ranking. The way on is to play one game again: its new answers replace its old ones (gameActions.ts).

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useGames } from '@/game/useGames';
import { space } from '@/theme/tokens';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { GamesCard } from './GamesCard';

export function MorePlay({ studentId, consented }: { studentId: string; consented: boolean }) {
  const { t } = useTranslation();
  const { games, restartGame } = useGames(studentId, consented);
  return (
    <View style={styles.column}>
      <EmptyState title={t('results.state.more_play')} body={t('results.state.more_play_body')} />
      {games ? <GamesCard games={games} onRestart={restartGame} again replace /> : null}
      <Button kind="text" label={t('play.backHome')} onPress={() => router.replace('/home')} />
    </View>
  );
}

const styles = StyleSheet.create({ column: { gap: space[4] } });
