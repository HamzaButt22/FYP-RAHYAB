// How readable the letter is (FR-94): a bar and the percent in words, never colour alone. With `before`, a
// faint mark shows where it was before this week, so the diary can show the letter sharpening or blurring.

import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { percent } from '@/diary/journal';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';

interface Props {
  share: number;
  before?: number;
  /** The words beside the bar; defaults to "62% readable". */
  label?: string;
}

export function ReadabilityBar({ share, before, label }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const pct = percent(share);
  const text = label ?? t('letter.readable', { pct });
  return (
    <View style={styles.wrap}>
      <View
        style={[styles.track, { backgroundColor: colors.sunken }]}
        accessibilityRole="progressbar"
        accessibilityLabel={text}
        accessibilityValue={{ min: 0, max: 100, now: pct }}
      >
        {before !== undefined && before > share ? (
          <View style={[styles.fill, { width: `${percent(before)}%`, backgroundColor: colors.border }]} />
        ) : null}
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: colors.secondary }]} />
        {before !== undefined && before < share && before > 0 ? (
          <View style={[styles.mark, { left: `${percent(before)}%`, backgroundColor: colors.onSecondary }]} />
        ) : null}
      </View>
      <AppText variant="label" color="muted" accessibilityElementsHidden importantForAccessibility="no">
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[1] },
  track: { height: space[3], borderRadius: radius.pill, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: radius.pill },
  mark: { position: 'absolute', top: 2, bottom: 2, width: 2, borderRadius: 1 },
});
