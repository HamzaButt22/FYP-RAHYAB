// S-26 Check yourself (FR-112, RFC-0006 section 4): 9 questions on one topic, 3 at each depth, one at a time,
// with no timer. After each answer the student sees why; at the end, three bars in words and how this try
// compares with the first. Never a grade, never shown to anyone else: kept on the phone (kv `checks:<id>`).

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { ListenButton } from '@/components/ListenButton';
import { Notice } from '@/components/Notice';
import { Screen } from '@/components/Screen';
import { PACKS } from '@/checks/packs';
import { DEPTHS, changeLine, itemsFor, recordAttempt, scoreCheck, type CheckHistory, type DepthScores } from '@/checks/score';
import { TOPIC_MAP } from '@/library/data';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

const levelFor = (share: number) => (share >= 2 / 3 ? 'most' : share >= 1 / 3 ? 'some' : share > 0 ? 'little' : 'notYet');

export default function CheckScreen() {
  const { t } = useTranslation();
  const tx = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  const { colors } = useTheme();
  const { topic: topicId } = useLocalSearchParams<{ topic: string }>();
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const topic = TOPIC_MAP.topics.find((tp) => tp.id === topicId);
  const items = useMemo(() => itemsFor(PACKS, topicId ?? ''), [topicId]);

  const [step, setStep] = useState(-1); // -1 intro, 0..n-1 questions, n result
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ scores: DepthScores; first: DepthScores | null } | null>(null);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

  // Save the try once all questions are answered: the first try stays as the "before".
  useEffect(() => {
    if (step !== items.length || result || !items.length) return;
    const scores = scoreCheck(items, answers);
    getKv().then((kv) => {
      const key = `checks:${studentId}`;
      const history = kv.get<CheckHistory>(key) ?? {};
      const first = history[topicId]?.first.scores ?? null;
      if (studentId) kv.set(key, recordAttempt(history, topicId, { at: new Date().toISOString(), scores }));
      setResult({ scores, first });
    }).catch(() => setResult({ scores, first: null })); // not saved on the phone, but the student still sees it
  }, [step, items, answers, result, studentId, topicId]);

  if (!topic || !items.length) {
    return (
      <Screen>
        <Header title={tx('topics.checkYourself')} onBack={goBack} />
        <AppText>{tx('checks.notFound')}</AppText>
      </Screen>
    );
  }

  const restart = () => {
    setAnswers({});
    setResult(null);
    setStep(0);
  };

  if (step === -1) {
    return (
      <Screen>
        <Header title={tx('topics.checkYourself')} onBack={goBack} />
        <AppText variant="displayL" accessibilityRole="header">
          {topic.title}
        </AppText>
        <AppText>{tx('checks.intro', { count: items.length })}</AppText>
        <Notice text={tx('checks.draft')} />
        <Button label={tx('checks.start')} onPress={() => setStep(0)} />
      </Screen>
    );
  }

  if (step >= items.length) {
    return (
      <Screen>
        <Header title={tx('topics.checkYourself')} onBack={goBack} />
        <AppText variant="heading" accessibilityRole="header">
          {tx('checks.resultTitle', { topic: topic.title })}
        </AppText>
        {result
          ? DEPTHS.map((d) => {
              const share = result.scores[d];
              if (share === null) return null; // fewer than 2 answers at this depth: no bar (TC-CHECK-02)
              const label = tx(`checks.depth.${d}`);
              const level = tx(`checks.level.${levelFor(share)}`);
              return (
                <View key={d} accessible accessibilityLabel={tx('checks.barA11y', { depth: label, level })} style={styles.bar}>
                  <View style={styles.barText}>
                    <AppText variant="label">{label}</AppText>
                    <AppText color="muted">{level}</AppText>
                  </View>
                  <View style={[styles.track, { backgroundColor: colors.sunken }]}>
                    <View style={[styles.fill, { width: `${Math.max(share, 0.04) * 100}%`, backgroundColor: colors.secondary }]} />
                  </View>
                </View>
              );
            })
          : null}
        {result ? <AppText variant="bodyL">{tx(`checks.change.${changeLine(result.first, result.scores)}`)}</AppText> : null}
        <Button label={tx('checks.done')} onPress={goBack} />
        <Button kind="text" label={tx('checks.again')} onPress={restart} />
      </Screen>
    );
  }

  const item = items[step];
  const chosen = answers[item.id];
  const answered = chosen !== undefined;
  const spoken = [item.question, ...item.options].join('. ');
  return (
    <Screen>
      <Header title={topic.title} onBack={goBack} />
      <AppText variant="caption" color="muted">
        {tx('checks.progress', { n: step + 1, total: items.length })}
      </AppText>
      <View style={styles.row}>
        <AppText variant="title" accessibilityRole="header" style={styles.grow}>
          {item.question}
        </AppText>
        <ListenButton auto id={`check:${item.id}`} text={spoken} />
      </View>
      {item.options.map((opt, i) => {
        const isRight = answered && i === item.answer;
        const isWrongPick = answered && i === chosen && i !== item.answer;
        return (
          <Pressable
            key={opt}
            accessibilityRole="button"
            accessibilityLabel={opt}
            accessibilityState={{ disabled: answered, selected: i === chosen }}
            disabled={answered}
            onPress={() => setAnswers((a) => ({ ...a, [item.id]: i }))}
            style={[
              styles.option,
              {
                backgroundColor: colors.surface,
                borderColor: isRight ? colors.success : isWrongPick ? colors.danger : colors.border,
                borderWidth: isRight || isWrongPick ? 3 : 1,
              },
            ]}
          >
            <AppText>{opt}</AppText>
          </Pressable>
        );
      })}
      {answered ? (
        <View accessibilityLiveRegion="polite" style={styles.feedback}>
          <AppText variant="label" color={chosen === item.answer ? 'text' : 'primaryText'}>
            {chosen === item.answer ? tx('checks.right') : tx('checks.wrong', { answer: item.options[item.answer] })}
          </AppText>
          <AppText>{item.why}</AppText>
          <Button
            label={step === items.length - 1 ? tx('checks.finish') : tx('checks.next')}
            onPress={() => setStep((s) => s + 1)}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  grow: { flex: 1 },
  option: { minHeight: touchMin, borderRadius: radius.lg, padding: space[3], justifyContent: 'center' },
  feedback: { gap: space[2] },
  bar: { gap: space[1] },
  barText: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 12, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: 12, borderRadius: radius.pill },
});
