import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen } from '@/components/LabUI';
import { CHEM_REACTIONS, countReactionAtoms, isReactionBalanced } from '@/engine/concepts';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

export default function ChemBalanceScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const [idx, setIdx] = useState(0);
  const rxn = CHEM_REACTIONS[idx];
  const [leftCounts, setLeftCounts] = useState<number[]>(() => rxn.reactants.map(() => 1));
  const [rightCounts, setRightCounts] = useState<number[]>(() => rxn.products.map(() => 1));
  const [checked, setChecked] = useState<boolean | null>(null);

  const counts = countReactionAtoms(rxn, leftCounts, rightCounts);
  const elements = Array.from(new Set([...Object.keys(counts.left), ...Object.keys(counts.right)]));

  const adjust = (side: 'left' | 'right', pos: number, delta: number) => {
    const updater = (arr: number[]) => arr.map((v, i) => (i === pos ? Math.max(1, Math.min(6, v + delta)) : v));
    if (side === 'left') setLeftCounts(updater);
    else setRightCounts(updater);
    setChecked(null);
  };

  const onVerify = () => {
    const ok = isReactionBalanced(counts);
    setChecked(ok);
    if (ok) {
      completeLab('chemBalance', { concepts: 14 }, 'science_lab');
    }
  };

  const nextReaction = () => {
    const next = (idx + 1) % CHEM_REACTIONS.length;
    setIdx(next);
    setLeftCounts(CHEM_REACTIONS[next].reactants.map(() => 1));
    setRightCounts(CHEM_REACTIONS[next].products.map(() => 1));
    setChecked(null);
  };

  return (
    <LabScreen title={t('chemBalance.title')} badge={t('chemBalance.badge')}>
      <Card>
        <HeadingText>{rxn.title}</HeadingText>
        <BodyText muted>{t('chemBalance.intro')}</BodyText>
        <BodyText muted>{rxn.note}</BodyText>
      </Card>

      <Card>
        <HeadingText>{t('chemBalance.reactants')}</HeadingText>
        {rxn.reactants.map((mol, i) => (
          <View key={mol.formula} style={[styles.molRow, { backgroundColor: colors.sunken }]}>
            <Text style={[styles.molLabel, { color: colors.text }]}>
              {leftCounts[i]} × {mol.formula}
            </Text>
            <View style={styles.steppers}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Decrease ${mol.formula}`}
                onPress={() => adjust('left', i, -1)}
                style={[styles.stepBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={[styles.stepText, { color: colors.text }]}>−</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Increase ${mol.formula}`}
                onPress={() => adjust('left', i, 1)}
                style={[styles.stepBtn, { backgroundColor: colors.secondary }]}
              >
                <Text style={[styles.stepText, { color: colors.onSecondary }]}>+</Text>
              </Pressable>
            </View>
          </View>
        ))}

        <HeadingText>{t('chemBalance.products')}</HeadingText>
        {rxn.products.map((mol, i) => (
          <View key={mol.formula} style={[styles.molRow, { backgroundColor: colors.sunken }]}>
            <Text style={[styles.molLabel, { color: colors.text }]}>
              {rightCounts[i]} × {mol.formula}
            </Text>
            <View style={styles.steppers}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Decrease ${mol.formula}`}
                onPress={() => adjust('right', i, -1)}
                style={[styles.stepBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={[styles.stepText, { color: colors.text }]}>−</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Increase ${mol.formula}`}
                onPress={() => adjust('right', i, 1)}
                style={[styles.stepBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.stepText, { color: colors.onPrimary }]}>+</Text>
              </Pressable>
            </View>
          </View>
        ))}

        <HeadingText>{t('chemBalance.atoms')}</HeadingText>
        <View style={styles.atomRow}>
          {elements.map((el) => {
            const l = counts.left[el] ?? 0;
            const r = counts.right[el] ?? 0;
            const eq = l === r && l > 0;
            return (
              <View
                key={el}
                style={[
                  styles.atomBadge,
                  { backgroundColor: colors.sunken, borderColor: eq ? colors.success : colors.border },
                ]}
              >
                <Text style={[styles.molLabel, { color: eq ? colors.success : colors.text }]}>
                  {el}: {l} = {r}
                </Text>
              </View>
            );
          })}
        </View>

        <ActionButton label={t('app.check')} onPress={onVerify} />
      </Card>

      {checked !== null ? (
        <FeedbackBanner
          kind={checked ? 'success' : 'danger'}
          message={checked ? t('chemBalance.win') : t('chemBalance.fail')}
          onContinue={checked ? () => router.back() : undefined}
        />
      ) : null}

      {checked ? <ActionButton label={t('app.nextStep')} kind="outline" onPress={nextReaction} /> : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  molRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space[3],
    borderRadius: radius.md,
  },
  molLabel: { fontSize: 16, fontWeight: '800' },
  steppers: { flexDirection: 'row', gap: space[2] },
  stepBtn: {
    width: touchMin,
    height: touchMin,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 20, fontWeight: '800' },
  atomRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginVertical: space[2] },
  atomBadge: { paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.md, borderWidth: 2 },
});
