import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen } from '@/components/LabUI';
import { DISPATCH_ROUNDS, checkDispatchRecall } from '@/engine/cognitive';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

type Phase = 'memorize' | 'distract' | 'recall' | 'result';

export default function DispatchMemoryScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const [roundIdx, setRoundIdx] = useState(0);
  const round = DISPATCH_ROUNDS[roundIdx];
  const [phase, setPhase] = useState<Phase>('memorize');
  const [entered, setEntered] = useState<number[]>([]);
  const [won, setWon] = useState(false);

  const onMathPick = (val: number) => {
    if (val === round.mathAnswer) {
      setPhase('recall');
    }
  };

  const tapDigit = (d: number) => {
    const next = [...entered, d];
    setEntered(next);
    if (next.length >= round.sequence.length) {
      const ok = checkDispatchRecall(round.sequence, next);
      setWon(ok);
      setPhase('result');
      if (ok) {
        completeLab('dispatchMemory', { memory: 14, logic: 4 }, 'tech_hub');
      }
    }
  };

  const restartRound = (advance: boolean) => {
    if (advance) setRoundIdx((roundIdx + 1) % DISPATCH_ROUNDS.length);
    setEntered([]);
    setWon(false);
    setPhase('memorize');
  };

  return (
    <LabScreen title={t('dispatchMemory.title')} badge={t('dispatchMemory.badge')}>
      <Card>
        <BodyText muted>{t('dispatchMemory.intro')}</BodyText>
      </Card>

      {phase === 'memorize' ? (
        <Card>
          <HeadingText>{t('dispatchMemory.memorize')}</HeadingText>
          <View style={styles.seqRow}>
            {round.sequence.map((num, i) => (
              <View key={i} style={[styles.seqBadge, { backgroundColor: colors.primary }]}>
                <Text style={[styles.seqDigit, { color: colors.onPrimary }]}>{num}</Text>
              </View>
            ))}
          </View>
          <ActionButton label="I memorized it →" onPress={() => setPhase('distract')} />
        </Card>
      ) : null}

      {phase === 'distract' ? (
        <Card>
          <HeadingText>{t('dispatchMemory.distract')}</HeadingText>
          <Text style={[styles.mathText, { color: colors.text }]}>{round.mathPrompt}</Text>
          <View style={styles.choiceGrid}>
            {round.mathChoices.map((c) => (
              <View key={c} style={{ width: '48%' }}>
                <ActionButton label={String(c)} kind="secondary" onPress={() => onMathPick(c)} />
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {phase === 'recall' ? (
        <Card>
          <HeadingText>
            {t('dispatchMemory.recall')} ({entered.length}/{round.sequence.length})
          </HeadingText>
          <View style={styles.seqRow}>
            {round.sequence.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.slot,
                  {
                    backgroundColor: i < entered.length ? colors.secondary : colors.sunken,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.seqDigit, { color: i < entered.length ? colors.onSecondary : colors.muted }]}>
                  {i < entered.length ? entered[i] : '?'}
                </Text>
              </View>
            ))}
          </View>
          <View style={styles.padGrid}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={`Platform ${d}`}
                onPress={() => tapDigit(d)}
                style={[styles.padKey, { backgroundColor: colors.sunken, borderColor: colors.border }]}
              >
                <Text style={[styles.padText, { color: colors.text }]}>{d}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      {phase === 'result' ? (
        <>
          <FeedbackBanner
            kind={won ? 'success' : 'danger'}
            message={won ? t('dispatchMemory.win') : `${t('dispatchMemory.fail')} (Expected: ${round.sequence.join('-')})`}
            onContinue={won ? () => router.back() : undefined}
          />
          <ActionButton
            label={won ? t('app.nextStep') : t('app.tryAgain')}
            kind="outline"
            onPress={() => restartRound(won)}
          />
        </>
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  seqRow: { flexDirection: 'row', justifyContent: 'center', gap: space[2], marginVertical: space[3] },
  seqBadge: { width: 52, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  slot: { width: 48, height: 48, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  seqDigit: { fontSize: 22, fontWeight: '800' },
  mathText: { fontSize: 24, fontWeight: '800', textAlign: 'center', marginVertical: space[3] },
  choiceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], justifyContent: 'space-between' },
  padGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], justifyContent: 'center' },
  padKey: {
    width: '30%',
    minHeight: touchMin + 4,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padText: { fontSize: 18, fontWeight: '800' },
});
