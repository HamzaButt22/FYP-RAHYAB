import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen } from '@/components/LabUI';
import { TRIAGE_CASES, evaluateTriageCase } from '@/engine/tryADay';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

export default function TriageScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const [caseIdx, setCaseIdx] = useState(0);
  const c = TRIAGE_CASES[caseIdx];
  const [checkId, setCheckId] = useState<string | null>(null);
  const [careId, setCareId] = useState<string | null>(null);
  const [res, setRes] = useState<{ passed: boolean; feedback: string } | null>(null);

  const onSubmit = () => {
    if (!checkId || !careId) return;
    const out = evaluateTriageCase(c, checkId, careId);
    setRes(out);
    if (out.passed) {
      completeLab('triage', { concepts: 10, readiness: 8 }, 'clinic_wing');
    }
  };

  const nextCase = () => {
    setCaseIdx((caseIdx + 1) % TRIAGE_CASES.length);
    setCheckId(null);
    setCareId(null);
    setRes(null);
  };

  return (
    <LabScreen title={t('triage.title')} badge={t('triage.badge')}>
      <Card>
        <HeadingText>{c.patient}</HeadingText>
        <BodyText muted>{t('triage.intro')}</BodyText>
        <View style={[styles.vitalsBox, { backgroundColor: colors.sunken }]}>
          <Text style={[styles.label, { color: colors.primaryText }]}>{t('triage.vitals')}</Text>
          {c.vitals.map((v) => (
            <BodyText key={v}>• {v}</BodyText>
          ))}
        </View>
      </Card>

      <Card>
        <HeadingText>{t('triage.pickCheck')}</HeadingText>
        {c.checks.map((opt) => {
          const selected = checkId === opt.id;
          return (
            <Pressable
              key={opt.id}
              accessibilityRole="radio"
              accessibilityLabel={opt.label}
              accessibilityState={{ selected }}
              onPress={() => {
                setCheckId(opt.id);
                setRes(null);
              }}
              style={[
                styles.optBtn,
                {
                  backgroundColor: selected ? colors.secondary : colors.sunken,
                  borderColor: selected ? colors.secondary : colors.border,
                },
              ]}
            >
              <Text style={[styles.optText, { color: selected ? colors.onSecondary : colors.text }]}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}

        <HeadingText>{t('triage.pickCare')}</HeadingText>
        {c.careOptions.map((opt) => {
          const selected = careId === opt.id;
          return (
            <Pressable
              key={opt.id}
              accessibilityRole="radio"
              accessibilityLabel={opt.label}
              accessibilityState={{ selected }}
              onPress={() => {
                setCareId(opt.id);
                setRes(null);
              }}
              style={[
                styles.optBtn,
                {
                  backgroundColor: selected ? colors.primary : colors.sunken,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[styles.optText, { color: selected ? colors.onPrimary : colors.text }]}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}

        <ActionButton label={t('app.check')} disabled={!checkId || !careId} onPress={onSubmit} />
      </Card>

      {res ? (
        <FeedbackBanner
          kind={res.passed ? 'success' : 'danger'}
          message={res.passed ? `${t('triage.win')} ${res.feedback}` : t('triage.wrong')}
          onContinue={res.passed ? () => router.back() : undefined}
        />
      ) : null}

      {res?.passed ? <ActionButton label={t('app.nextStep')} kind="outline" onPress={nextCase} /> : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  vitalsBox: { padding: space[3], borderRadius: radius.md, gap: 4 },
  label: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase' },
  optBtn: {
    minHeight: touchMin,
    justifyContent: 'center',
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radius.md,
    borderWidth: 1,
  },
  optText: { fontSize: 14, fontWeight: '700' },
});
