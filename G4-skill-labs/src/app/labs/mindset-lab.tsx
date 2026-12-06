import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen } from '@/components/LabUI';
import { MINDSET_CHALLENGES, evaluateMindsetChoice } from '@/engine/lifeSkills';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

export default function MindsetLabScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const ch = MINDSET_CHALLENGES[0];
  const [mode, setMode] = useState<'pick' | 'safe' | 'stretch' | 'strategy' | 'done'>('pick');
  const [strategyUsed, setStrategyUsed] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const answer = (selectedIdx: number) => {
    const isSafe = mode === 'safe';
    const expected = isSafe ? ch.safeAnswerIndex : ch.stretchAnswerIndex;
    const correct = selectedIdx === expected;
    const res = evaluateMindsetChoice(ch, isSafe ? 'safe' : 'stretch', correct, strategyUsed);

    if (res.needsStrategyShift) {
      setFeedback({ ok: false, msg: res.message });
      setMode('strategy');
      return;
    }

    setFeedback({ ok: correct, msg: res.message });
    if (correct) {
      setMode('done');
      completeLab('mindsetLab', { readiness: 10, logic: 8 }, 'town_council');
    }
  };

  const pickStrategy = (id: string) => {
    setStrategyUsed(id);
    setFeedback({
      ok: true,
      msg: id === ch.bestStrategyId ? 'Tip: Look at the gaps: 2(+4)→6(+6)→12(+8)→20(+10)→30(+12)!' : 'Try writing the step gaps down first!',
    });
    setMode('stretch');
  };

  return (
    <LabScreen title={t('mindsetLab.title')} badge={t('mindsetLab.badge')}>
      <Card>
        <BodyText muted>{t('mindsetLab.intro')}</BodyText>
      </Card>

      {mode === 'pick' ? (
        <Card>
          <HeadingText>Choose your challenge level</HeadingText>
          <ActionButton label={t('mindsetLab.safeBtn')} kind="secondary" onPress={() => setMode('safe')} />
          <ActionButton label={t('mindsetLab.stretchBtn')} kind="primary" onPress={() => setMode('stretch')} />
        </Card>
      ) : null}

      {mode === 'safe' || mode === 'stretch' ? (
        <Card>
          <HeadingText>{mode === 'safe' ? ch.safePrompt : ch.stretchPrompt}</HeadingText>
          <View style={styles.optRow}>
            {(mode === 'safe' ? ch.safeOptions : ch.stretchOptions).map((opt, i) => (
              <Pressable
                key={opt}
                accessibilityRole="button"
                accessibilityLabel={opt}
                onPress={() => answer(i)}
                style={[styles.optBtn, { backgroundColor: colors.sunken, borderColor: colors.border }]}
              >
                <Text style={[styles.optText, { color: colors.text }]}>{opt}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      {mode === 'strategy' ? (
        <Card>
          <HeadingText>{t('mindsetLab.strategyPrompt')}</HeadingText>
          {ch.strategies.map((s) => (
            <ActionButton key={s.id} label={s.label} kind="outline" onPress={() => pickStrategy(s.id)} />
          ))}
        </Card>
      ) : null}

      {feedback ? (
        <FeedbackBanner
          kind={feedback.ok ? 'success' : 'info'}
          message={feedback.msg}
          onContinue={mode === 'done' ? () => router.back() : undefined}
        />
      ) : null}

      {mode === 'done' ? (
        <ActionButton
          label={t('app.tryAgain')}
          kind="outline"
          onPress={() => {
            setMode('pick');
            setStrategyUsed(undefined);
            setFeedback(null);
          }}
        />
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  optRow: { flexDirection: 'row', gap: space[2], marginTop: space[2] },
  optBtn: {
    flex: 1,
    minHeight: touchMin,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optText: { fontSize: 18, fontWeight: '800' },
});
