// Home's "This week" list (S-07): each game of the week with its banner, its name and where it stands (done,
// next, later, skipped). The state is said in words and with an icon, never by colour alone. Read-only: the Play card
// above it starts the next game.

import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Circle, Play, SkipForward } from 'lucide-react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { GameBanner, gameOf } from './GameBanner';

export interface WeekRow {
  id: string;
  module: string;
  state: 'done' | 'next' | 'later' | 'skipped';
}

export function WeekList({ title, rows }: { title: string; rows: WeekRow[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      {rows.map((row, i) => {
        const name = t(`home.games.${gameOf(row.module)}.name`);
        const state = t(`home.stepState.${row.state}`);
        const Icon = row.state === 'done' ? Check : row.state === 'next' ? Play : row.state === 'skipped' ? SkipForward : Circle;
        const next = row.state === 'next';
        return (
          <View
            key={row.id}
            style={[
              styles.row,
              { backgroundColor: colors.sunken, borderColor: next ? colors.primary : colors.sunken },
            ]}
            accessible
            accessibilityLabel={t('home.stepLabel', { n: i + 1, name, state })}
          >
            <View style={[styles.thumb, { backgroundColor: colors.bg }]}>
              <GameBanner game={gameOf(row.module)} />
            </View>
            <View style={styles.text}>
              <AppText variant="heading">{name}</AppText>
              <View style={styles.state}>
                <Icon size={16} color={next ? colors.primaryText : colors.muted} />
                <AppText variant="label" color={next ? 'primaryText' : 'muted'}>
                  {state}
                </AppText>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl, padding: space[4], gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[2], borderRadius: radius.lg, borderWidth: 2 },
  thumb: { width: 88, height: 56, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space[1] },
  state: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
});
