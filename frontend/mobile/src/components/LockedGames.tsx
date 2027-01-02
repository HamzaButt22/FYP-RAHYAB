// Before the family's OK (FR-05): the three games by name, each with a lock and the word "Locked", and where the
// student can go meanwhile. Nothing here opens a game or a result.

import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';

const GAMES = ['valley', 'mela', 'shehar'] as const;

export function LockedGames() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText variant="title" accessibilityRole="header">
        {t('home.yourGames')}
      </AppText>
      {GAMES.map((game) => (
        <View key={game} style={[styles.row, { backgroundColor: colors.sunken }]} accessible accessibilityLabel={`${t(`home.games.${game}.name`)}, ${t('home.locked')}`}>
          <View style={styles.grow}>
            <AppText variant="title">{t(`home.games.${game}.name`)}</AppText>
            <AppText variant="label" color="muted">
              {t(`home.games.${game}.about`)}
            </AppText>
          </View>
          <Lock color={colors.muted} size={22} accessibilityElementsHidden importantForAccessibility="no" />
          <AppText variant="label" color="muted">
            {t('home.locked')}
          </AppText>
        </View>
      ))}
      <AppText color="muted">{t('home.lockedBody')}</AppText>
      <Button label={t('home.lookAround')} onPress={() => router.navigate('/explore')} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl, padding: space[4], gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderRadius: radius.lg },
  grow: { flex: 1, gap: space[1] },
});
