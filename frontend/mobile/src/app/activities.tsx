// The completion check (FR-119): opens when no game is left to play in order, because each one is finished or
// skipped. All finished: on to the paths. Otherwise: which games are left, and a way into each of them.

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { GamesCard } from '@/components/GamesCard';
import { GamesIncomplete } from '@/components/GamesIncomplete';
import { Header } from '@/components/Header';
import { LoadingNote } from '@/components/LoadingNote';
import { Screen } from '@/components/Screen';
import { allCompleted } from '@/game/status';
import { useGames } from '@/game/useGames';
import { useAppState } from '@/state/AppState';
import { space } from '@/theme/tokens';

const goHome = () => router.replace('/home');

export default function ActivitiesScreen() {
  const { t } = useTranslation();
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const consented = session?.consentState === 'granted';
  const { games, restartGame } = useGames(studentId, consented);
  return (
    <Screen>
      <Header title={t('home.yourGames')} onBack={goHome} />
      {games === null ? <LoadingNote label={t('play.loading')} /> : null}
      {games && !allCompleted(games) ? <GamesIncomplete studentId={studentId} consented={consented} /> : null}
      {games && allCompleted(games) ? (
        <View style={styles.column}>
          <EmptyState
            title={t('games.allDone')}
            body={t('games.allDoneBody')}
            action={{ label: t('home.seePaths'), onPress: () => router.replace('/results') }}
          />
          <GamesCard games={games} onRestart={restartGame} />
          <Button kind="text" label={t('play.backHome')} onPress={goHome} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ column: { gap: space[4] } });
