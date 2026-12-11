import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Rect } from 'react-native-svg';

import {
  ActionButton,
  Board,
  Card,
  FeedbackBanner,
  HeadingText,
  LabScreen,
  LevelPicker,
  BodyText,
  Tap,
  WinBanner,
  useLabLevels,
} from '@/labs/components/LabUI';
import { MINDSET_CHALLENGES, evaluateMindsetChoice } from '@/labs/engine/lifeSkills';
import { t } from '@/labs/t';
import { mindsetLabTheme } from '@/labs/theme/games/mindsetLab';
import { radius, space, touchMin } from '@/labs/theme/tokens';

const B = mindsetLabTheme.board;
type Mode = 'pick' | 'safe' | 'stretch' | 'strategy' | 'done';

/** Night hill with one step per level: flags on cleared steps, the climber on the current one. */
function HillBoard({ count, cleared, current }: { count: number; cleared: number[]; current: number }) {
  const W = 340;
  const H = 170;
  const step = (i: number) => ({ x: 30 + (i * (W - 70)) / Math.max(1, count - 1), y: H - 30 - (i * (H - 70)) / Math.max(1, count - 1) });
  const stars = [[30, 20], [90, 40], [150, 14], [210, 34], [300, 18], [250, 60]];
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <Rect x={0} y={0} width={W} height={H} fill={B.sky} />
      {stars.map(([x, y], i) => (
        <Circle key={i} cx={x} cy={y} r={1.8} fill={B.star} />
      ))}
      <Polygon points={`0,${H} ${W - 20},40 ${W},60 ${W},${H}`} fill={B.hill} stroke={B.hillEdge} strokeWidth={2} />
      {Array.from({ length: count - 1 }, (_, i) => {
        const a = step(i);
        const b = step(i + 1);
        return <Line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={B.path} strokeWidth={2} strokeDasharray="5 5" />;
      })}
      {Array.from({ length: count }, (_, i) => {
        const p = step(i);
        const done = cleared.includes(i);
        return (
          <G key={i}>
            <Circle cx={p.x} cy={p.y} r={6} fill={done ? B.done : B.hillEdge} />
            {done ? (
              <>
                <Line x1={p.x} y1={p.y} x2={p.x} y2={p.y - 26} stroke={B.path} strokeWidth={2} />
                <Path d={`M ${p.x} ${p.y - 26} L ${p.x + 16} ${p.y - 20} L ${p.x} ${p.y - 14} Z`} fill={B.flag} />
              </>
            ) : null}
            {i === current ? <Circle cx={p.x - 12} cy={p.y - 10} r={7} fill={B.climber} /> : null}
          </G>
        );
      })}
    </Svg>
  );
}

export default function MindsetLabScreen() {
  const { colors } = mindsetLabTheme; // the screen sits outside its own GameThemeScope
  const levels = useLabLevels('mindsetLab', MINDSET_CHALLENGES.length);
  const ch = MINDSET_CHALLENGES[levels.index];
  const [mode, setMode] = useState<Mode>('pick');
  const [strategyUsed, setStrategyUsed] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const restart = () => {
    setMode('pick');
    setStrategyUsed(undefined);
    setFeedback(null);
  };

  const pick = (i: number) => {
    levels.setIndex(i);
    restart();
  };

  const answer = (selectedIdx: number) => {
    const isSafe = mode === 'safe';
    const correct = selectedIdx === (isSafe ? ch.safeAnswerIndex : ch.stretchAnswerIndex);
    const res = evaluateMindsetChoice(ch, isSafe ? 'safe' : 'stretch', correct, strategyUsed);

    if (res.needsStrategyShift) {
      setFeedback({ ok: false, msg: res.message });
      setMode('strategy');
      return;
    }
    setFeedback({ ok: correct, msg: res.message });
    if (correct && isSafe) setMode('stretch'); // warm-up done: now try the stretch
    if (correct && !isSafe) {
      setMode('done');
      levels.win({ readiness: 2, logic: 2 }, 'town_council');
    }
  };

  const pickStrategy = (id: string) => {
    setStrategyUsed(id);
    setFeedback({ ok: true, msg: id === ch.bestStrategyId ? ch.tip : `${t('mindsetLab.tryOther')} ${ch.tip}` });
    setMode('stretch');
  };

  return (
    <LabScreen labId="mindsetLab" title={t('mindsetLab.title')} badge={t('mindsetLab.badge')}>
      <LevelPicker levels={levels} onPick={pick} />

      <Board label={t('mindsetLab.boardA11y', { done: levels.cleared.length, total: levels.count })}>
        <HillBoard count={levels.count} cleared={levels.cleared} current={levels.index} />
      </Board>

      <Card>
        <BodyText muted>{t('mindsetLab.intro')}</BodyText>
      </Card>

      {mode === 'pick' ? (
        <Card>
          <HeadingText>{t('mindsetLab.chooseLevel')}</HeadingText>
          <ActionButton label={t('mindsetLab.safeBtn')} kind="secondary" onPress={() => setMode('safe')} />
          <ActionButton label={t('mindsetLab.stretchBtn')} kind="primary" onPress={() => setMode('stretch')} />
        </Card>
      ) : null}

      {mode === 'safe' || mode === 'stretch' ? (
        <Card>
          <HeadingText>{mode === 'safe' ? ch.safePrompt : ch.stretchPrompt}</HeadingText>
          <View style={styles.optRow}>
            {(mode === 'safe' ? ch.safeOptions : ch.stretchOptions).map((opt, i) => (
              <Tap
                key={opt}
                accessibilityRole="button"
                accessibilityLabel={opt}
                onPress={() => answer(i)}
                style={[styles.optBtn, { backgroundColor: colors.sunken, borderColor: colors.border }]}
              >
                <Text style={[styles.optText, { color: colors.text }]}>{opt}</Text>
              </Tap>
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

      {mode === 'done' && feedback ? (
        <WinBanner message={`${feedback.msg} ${t('mindsetLab.win')}`} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : feedback ? (
        <FeedbackBanner kind={feedback.ok ? 'info' : 'danger'} message={feedback.msg} />
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  optRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[2] },
  optBtn: {
    flexGrow: 1,
    minWidth: 90,
    minHeight: touchMin,
    paddingHorizontal: space[2],
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optText: { fontSize: 17, fontWeight: '800' },
});
