// "Your games" (FR-117 to FR-119): each game's name, where it stands in words, a progress bar with its
// percent, and what the student can do with it: play, resume or restart. Used on Home and wherever the app
// says that games are still to be finished.

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { overallPercent, type GameId, type GameState } from '@/game/status';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { confirmRestart } from './confirmRestart';
import { gameOf } from './GameBanner';
import { ReadabilityBar } from './ReadabilityBar';

interface Props {
  games: readonly GameState[];
  onRestart: (game: GameId) => void;
  /** Replace the screen instead of opening the game on top of it. */
  replace?: boolean;
  /** Offer to play a finished game again (MorePlay.tsx). */
  again?: boolean;
}

export function GamesCard({ games, onRestart, replace = false, again = false }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const finished = games.filter((g) => g.status === 'completed').length;
  const play = (game: GameId) => {
    const to = { pathname: '/play' as const, params: { game } };
    if (replace) router.replace(to);
    else router.push(to);
  };
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText variant="title" accessibilityRole="header">
        {t('home.yourGames')}
      </AppText>
      <AppText color="muted">{t('games.summary', { n: finished, total: games.length, left: games.length - finished })}</AppText>
      <ReadabilityBar share={overallPercent(games) / 100} label={t('games.overall', { pct: overallPercent(games) })} />
      {games.map((g) => {
        const name = t(`home.games.${gameOf(g.id)}.name`);
        return (
          <View key={g.id} style={[styles.game, { backgroundColor: colors.sunken }]}>
            <View style={styles.row}>
              <AppText variant="heading" style={styles.grow}>
                {name}
              </AppText>
              <AppText variant="label" color={g.status === 'completed' ? 'success' : 'muted'}>
                {t(`games.status.${g.status}`)}
              </AppText>
            </View>
            <View style={[styles.bar, { backgroundColor: colors.surface }]}>
              <ReadabilityBar share={g.percent / 100} label={t('games.percentOf', { name, pct: g.percent })} />
            </View>
            {g.status === 'completed' ? (
              again ? (
                <Button
                  label={t('games.again')}
                  accessibilityLabel={t('games.againName', { name })}
                  onPress={() => confirmRestart(t, g.id, () => onRestart(g.id))}
                />
              ) : null
            ) : (
              <View style={styles.row}>
                <View style={styles.grow}>
                  <Button
                    label={g.begun ? t('games.resume') : t('games.play')}
                    accessibilityLabel={t(g.begun ? 'games.resumeName' : 'games.playName', { name })}
                    onPress={() => play(g.id)}
                  />
                </View>
                {g.begun ? (
                  <View style={styles.grow}>
                    <Button
                      kind="text"
                      label={t('games.restart')}
                      accessibilityLabel={t('games.restartName', { name })}
                      onPress={() => confirmRestart(t, g.id, () => onRestart(g.id))}
                    />
                  </View>
                ) : null}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl, padding: space[4], gap: space[3] },
  game: { borderRadius: radius.lg, padding: space[3], gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  grow: { flex: 1 },
  bar: { borderRadius: radius.md, padding: space[2] },
});
