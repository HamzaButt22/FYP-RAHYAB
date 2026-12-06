import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen } from '@/components/LabUI';
import { BOOLEAN_VAULT_LEVELS, type SwitchMap, evaluateBooleanVault } from '@/engine/cognitive';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

export default function LogicGridScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const [idx, setIdx] = useState(0);
  const level = BOOLEAN_VAULT_LEVELS[idx];
  const [switches, setSwitches] = useState<SwitchMap>({ A: false, B: false, C: false });
  const [submitted, setSubmitted] = useState(false);

  const evalResult = evaluateBooleanVault(level, switches);

  const toggle = (key: keyof SwitchMap) => {
    setSwitches((prev) => ({ ...prev, [key]: !prev[key] }));
    setSubmitted(false);
  };

  const onCheck = () => {
    setSubmitted(true);
    if (evalResult.allSatisfied) {
      completeLab('logicGrid', { logic: 14 }, 'logic_tower');
    }
  };

  const nextLevel = () => {
    setIdx((idx + 1) % BOOLEAN_VAULT_LEVELS.length);
    setSwitches({ A: false, B: false, C: false });
    setSubmitted(false);
  };

  return (
    <LabScreen title={t('logicGrid.title')} badge={t('logicGrid.badge')}>
      <Card>
        <HeadingText>{level.title}</HeadingText>
        <BodyText muted>{t('logicGrid.intro')}</BodyText>

        <View style={styles.switchRow}>
          {(['A', 'B', 'C'] as const).map((k) => {
            const on = switches[k];
            return (
              <Pressable
                key={k}
                accessibilityRole="switch"
                accessibilityLabel={`Switch ${k}`}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(k)}
                style={[
                  styles.switchBtn,
                  {
                    backgroundColor: on ? colors.secondary : colors.sunken,
                    borderColor: on ? colors.secondary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.switchLetter, { color: on ? colors.onSecondary : colors.text }]}>{k}</Text>
                <Text style={[styles.switchState, { color: on ? colors.onSecondary : colors.muted }]}>
                  {on ? 'ON' : 'OFF'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <HeadingText>{t('logicGrid.rulesHeading')}</HeadingText>
        <View style={styles.ruleList}>
          {evalResult.ruleResults.map((r) => (
            <View
              key={r.id}
              style={[
                styles.ruleRow,
                {
                  backgroundColor: colors.sunken,
                  borderColor: submitted ? (r.ok ? colors.success : colors.danger) : colors.border,
                },
              ]}
            >
              <Text style={[styles.ruleText, { color: colors.text }]}>{r.label}</Text>
              {submitted ? (
                <Text style={[styles.ruleStatus, { color: r.ok ? colors.success : colors.danger }]}>
                  {r.ok ? 'PASS' : 'FAIL'}
                </Text>
              ) : null}
            </View>
          ))}
        </View>

        <ActionButton label={t('app.check')} onPress={onCheck} />
      </Card>

      {submitted ? (
        <FeedbackBanner
          kind={evalResult.allSatisfied ? 'success' : 'danger'}
          message={evalResult.allSatisfied ? t('logicGrid.win') : t('logicGrid.fail')}
          onContinue={evalResult.allSatisfied ? () => router.back() : undefined}
        />
      ) : null}

      {submitted && evalResult.allSatisfied ? (
        <ActionButton label={t('app.nextStep')} kind="outline" onPress={nextLevel} />
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', gap: space[3], marginVertical: space[2] },
  switchBtn: {
    flex: 1,
    minHeight: 76,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  switchLetter: { fontSize: 22, fontWeight: '800' },
  switchState: { fontSize: 13, fontWeight: '700' },
  ruleList: { gap: space[2], marginVertical: space[2] },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    gap: space[2],
  },
  ruleText: { fontSize: 14, fontWeight: '600', flex: 1 },
  ruleStatus: { fontSize: 12, fontWeight: '800' },
});
