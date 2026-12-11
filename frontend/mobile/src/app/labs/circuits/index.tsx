// S-37a Electronics bench: the lab sheets (Skill Labs v3, FR-113). Each sheet opens the bench in landscape with
// its own box of parts. Progress stays on the phone (LabStore); labs never change path scores.
import { router, type Href } from 'expo-router';
import { ChevronRight, CircleCheck } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { useLabs } from '@/labs/state/LabStore';
import { t } from '@/labs/t';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';
import { SHEETS } from '@/workbench/sim/sheets';

export default function ElectronicsSheets() {
  const { colors } = useTheme();
  const { growth } = useLabs();
  const done = growth.completedLevels.circuits ?? [];
  return (
    <Screen>
      <Header title={t('circuits.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/labs' as Href))} />
      <AppText variant="caption" color="muted">
        {t('circuits.subject')}
      </AppText>
      <AppText>{t('bench.intro')}</AppText>
      <AppText variant="caption" color="muted">
        {t('bench.draft')}
      </AppText>
      <View style={[styles.list, { borderColor: colors.border }]}>
        {SHEETS.map((s, i) => {
          const finished = done.includes(s.level);
          const title = t(`bench.sheets.${s.id}.title`);
          const subject = t(`bench.sheets.${s.id}.subject`);
          return (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={[title, subject, finished ? t('bench.done') : ''].filter(Boolean).join(', ')}
              onPress={() => router.push(`/labs/circuits/${s.id}` as Href)}
              style={({ pressed }) => [
                styles.row,
                { borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: pressed ? colors.sunken : colors.surface },
              ]}
            >
              <View style={styles.flex}>
                <AppText variant="label">{title}</AppText>
                <AppText variant="caption" color="muted">
                  {subject}
                </AppText>
              </View>
              {finished ? <CircleCheck size={22} color={colors.success} accessibilityElementsHidden importantForAccessibility="no" /> : null}
              <ChevronRight size={22} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no" />
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[3], minHeight: touchMin + 16 },
  flex: { flex: 1 },
});
