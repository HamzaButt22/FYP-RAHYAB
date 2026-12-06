import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen } from '@/components/LabUI';
import { BUG_HUNTER_LEVELS, type RuleCondition, type RouterRule, evaluateBugRouter } from '@/engine/tryADay';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

const CONDITIONS: RuleCondition[] = ['isStudent', 'isTeacher', 'hasPass', 'else'];
const TARGETS: RouterRule['target'][] = ['Main Gate', 'Office Desk', 'Blocked'];

export default function BugHunterScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const level = BUG_HUNTER_LEVELS[0];
  const [rules, setRules] = useState<RouterRule[]>(() => level.buggyRules.map((r) => ({ ...r })));
  const [result, setResult] = useState<ReturnType<typeof evaluateBugRouter> | null>(null);

  const cycleCond = (idx: number) => {
    setRules((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = CONDITIONS[(CONDITIONS.indexOf(r.condition) + 1) % CONDITIONS.length];
        return { ...r, condition: next };
      }),
    );
    setResult(null);
  };

  const cycleTarget = (idx: number) => {
    setRules((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = TARGETS[(TARGETS.indexOf(r.target) + 1) % TARGETS.length];
        return { ...r, target: next };
      }),
    );
    setResult(null);
  };

  const onRun = () => {
    const res = evaluateBugRouter(level, rules);
    setResult(res);
    if (res.allPassed) {
      completeLab('bugHunter', { logic: 12, concepts: 8 }, 'tech_hub');
    }
  };

  return (
    <LabScreen title={t('bugHunter.title')} badge={t('bugHunter.badge')}>
      <Card>
        <HeadingText>{level.title}</HeadingText>
        <BodyText muted>{t('bugHunter.intro')}</BodyText>
      </Card>

      <Card>
        <HeadingText>IF / ELSE Rules (Tap to fix)</HeadingText>
        <View style={styles.ruleList}>
          {rules.map((r, i) => (
            <View key={r.id} style={[styles.ruleRow, { backgroundColor: colors.sunken, borderColor: colors.border }]}>
              <Text style={[styles.prefix, { color: colors.muted }]}>{i === 0 ? 'IF' : 'ELSE IF'}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Condition ${i + 1}: ${r.condition}`}
                onPress={() => cycleCond(i)}
                style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.secondary }]}
              >
                <Text style={[styles.pillText, { color: colors.secondaryText }]}>{r.condition}</Text>
              </Pressable>
              <Text style={[styles.prefix, { color: colors.muted }]}>→</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Target ${i + 1}: ${r.target}`}
                onPress={() => cycleTarget(i)}
                style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.primary }]}
              >
                <Text style={[styles.pillText, { color: colors.primaryText }]}>{r.target}</Text>
              </Pressable>
            </View>
          ))}
        </View>

        <ActionButton label={t('bugHunter.runTests')} onPress={onRun} />
      </Card>

      <Card>
        <HeadingText>{t('bugHunter.testInput')}</HeadingText>
        {level.testCases.map((tc, i) => {
          const r = result?.results[i];
          return (
            <View key={tc.name} style={[styles.testRow, { borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.pillText, { color: colors.text }]}>{tc.name}</Text>
                <BodyText muted>Expected: {tc.expectedGate}</BodyText>
              </View>
              {r ? (
                <Text style={[styles.pillText, { color: r.ok ? colors.success : colors.danger }]}>
                  {r.ok ? `✓ ${r.actual}` : `✗ Got ${r.actual}`}
                </Text>
              ) : null}
            </View>
          );
        })}
      </Card>

      {result ? (
        <FeedbackBanner
          kind={result.allPassed ? 'success' : 'danger'}
          message={result.allPassed ? t('bugHunter.win') : t('bugHunter.fail')}
          onContinue={result.allPassed ? () => router.back() : undefined}
        />
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  ruleList: { gap: space[2], marginVertical: space[2] },
  ruleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[2],
    padding: space[2],
    borderRadius: radius.md,
    borderWidth: 1,
  },
  prefix: { fontSize: 12, fontWeight: '800' },
  pill: {
    minHeight: touchMin,
    paddingHorizontal: space[3],
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  pillText: { fontSize: 14, fontWeight: '700' },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[2],
    borderBottomWidth: 1,
  },
});
