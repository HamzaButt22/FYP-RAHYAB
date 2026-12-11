import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';

import {
  ActionButton,
  Board,
  BodyText,
  Card,
  FeedbackBanner,
  HeadingText,
  LabScreen,
  LevelPicker,
  Tap,
  WinBanner,
  useLabLevels,
} from '@/labs/components/LabUI';
import { DISPATCH_ROUNDS, checkDispatchRecall } from '@/labs/engine/cognitive';
import { t } from '@/labs/t';
import { hapticError } from '@/labs/services/feedback';
import { dispatchMemoryTheme } from '@/labs/theme/games/dispatchMemory';
import { radius, space, touchMin } from '@/labs/theme/tokens';

const B = dispatchMemoryTheme.board;
const SHOW_MS = 900;
const GAP_MS = 300;

type Phase = 'ready' | 'flash' | 'distract' | 'recall' | 'result';

/** Station board: one big LED number at a time, with a lamp per platform call. */
function StationBoard({ big, lamps, entered }: { big: string; lamps: number; entered: (number | null)[] }) {
  const W = 340;
  const slot = Math.min(40, (W - 40) / entered.length);
  return (
    <Svg width="100%" height={190} viewBox={`0 0 ${W} 190`}>
      <Rect x={0} y={0} width={W} height={190} fill={B.panel} />
      <Rect x={10} y={10} width={W - 20} height={110} rx={10} fill={B.ledOff} stroke={B.frame} strokeWidth={3} />
      <SvgText x={W / 2} y={95} fontSize={72} fontWeight="bold" fill={B.led} textAnchor="middle">
        {big}
      </SvgText>
      {entered.map((d, i) => {
        const x = W / 2 - (entered.length * slot) / 2 + i * slot + slot / 2;
        return (
          <Circle key={i} cx={x} cy={136} r={Math.min(12, slot / 2 - 3)} fill={i < lamps ? B.lamp : B.ledOff} stroke={B.frame} />
        );
      })}
      {entered.map((d, i) => {
        const x = W / 2 - (entered.length * slot) / 2 + i * slot + slot / 2;
        return d === null ? null : (
          <SvgText key={`d${i}`} x={x} y={141} fontSize={14} fontWeight="bold" fill={B.panel} textAnchor="middle">
            {d}
          </SvgText>
        );
      })}
      <Line x1={0} y1={170} x2={W} y2={170} stroke={B.rail} strokeWidth={3} />
      <Line x1={0} y1={180} x2={W} y2={180} stroke={B.rail} strokeWidth={3} />
      {Array.from({ length: 18 }, (_, i) => (
        <Rect key={i} x={i * 20} y={166} width={6} height={18} fill={B.sleeper} />
      ))}
    </Svg>
  );
}

export default function DispatchMemoryScreen() {
  const { colors } = dispatchMemoryTheme; // the screen sits outside its own GameThemeScope
  const levels = useLabLevels('dispatchMemory', DISPATCH_ROUNDS.length);
  const round = DISPATCH_ROUNDS[levels.index];
  const [phase, setPhase] = useState<Phase>('ready');
  const [flashPos, setFlashPos] = useState(-1);
  const [showDigit, setShowDigit] = useState(false);
  const [entered, setEntered] = useState<number[]>([]);
  const [won, setWon] = useState(false);
  const [mathMiss, setMathMiss] = useState(false);

  const reset = () => {
    setPhase('ready');
    setFlashPos(-1);
    setShowDigit(false);
    setEntered([]);
    setWon(false);
    setMathMiss(false);
  };

  const pick = (i: number) => {
    levels.setIndex(i);
    reset();
  };

  // Shows each number on its own, then moves on to the ticket check.
  useEffect(() => {
    if (phase !== 'flash') return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    round.sequence.forEach((_, i) => {
      const start = i * (SHOW_MS + GAP_MS);
      timers.push(setTimeout(() => { setFlashPos(i); setShowDigit(true); }, start));
      timers.push(setTimeout(() => setShowDigit(false), start + SHOW_MS));
    });
    timers.push(setTimeout(() => setPhase('distract'), round.sequence.length * (SHOW_MS + GAP_MS)));
    return () => timers.forEach(clearTimeout);
  }, [phase, round]);

  const onMathPick = (val: number) => {
    if (val === round.mathAnswer) {
      setMathMiss(false);
      setPhase('recall');
    } else {
      hapticError();
      setMathMiss(true);
    }
  };

  const tapDigit = (d: number) => {
    const next = [...entered, d];
    setEntered(next);
    if (next.length >= round.sequence.length) {
      const ok = checkDispatchRecall(round.sequence, next);
      setWon(ok);
      setPhase('result');
      if (ok) levels.win({ memory: 3, logic: 1 }, 'tech_hub');
    }
  };

  const slots = round.sequence.map((_, i) => (phase === 'recall' || phase === 'result' ? entered[i] ?? null : null));
  const big =
    phase === 'flash' && showDigit ? String(round.sequence[flashPos]) : phase === 'ready' ? '?' : phase === 'flash' ? '' : '…';
  const lamps = phase === 'flash' ? flashPos + 1 : phase === 'ready' ? 0 : round.sequence.length;

  return (
    <LabScreen labId="dispatchMemory" title={t('dispatchMemory.title')} badge={t('dispatchMemory.badge')}>
      <LevelPicker levels={levels} onPick={pick} />

      <Card>
        <HeadingText>{t('dispatchMemory.levelTitle', { n: round.sequence.length })}</HeadingText>
        <BodyText muted>{t('dispatchMemory.intro')}</BodyText>
      </Card>

      <Board
        label={
          phase === 'flash' && showDigit
            ? String(round.sequence[flashPos])
            : t('dispatchMemory.boardA11y', { n: round.sequence.length })
        }
      >
        <StationBoard big={big} lamps={lamps} entered={slots} />
      </Board>

      {phase === 'ready' ? (
        <Card>
          <BodyText>{t('dispatchMemory.ready', { n: round.sequence.length })}</BodyText>
          <ActionButton label={t('dispatchMemory.start')} onPress={() => setPhase('flash')} />
        </Card>
      ) : null}

      {phase === 'flash' ? (
        <Card>
          <HeadingText>{t('dispatchMemory.memorize')}</HeadingText>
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
          {mathMiss ? <BodyText muted>{t('dispatchMemory.mathMiss')}</BodyText> : null}
        </Card>
      ) : null}

      {phase === 'recall' ? (
        <Card>
          <HeadingText>
            {t('dispatchMemory.recall')} ({entered.length}/{round.sequence.length})
          </HeadingText>
          <View style={styles.padGrid}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
              <Tap
                key={d}
                accessibilityRole="button"
                accessibilityLabel={t('dispatchMemory.platform', { n: d })}
                onPress={() => tapDigit(d)}
                style={[styles.padKey, { backgroundColor: colors.sunken, borderColor: colors.border }]}
              >
                <Text style={[styles.padText, { color: colors.text }]}>{d}</Text>
              </Tap>
            ))}
          </View>
          <ActionButton
            label={t('dispatchMemory.undo')}
            kind="outline"
            disabled={entered.length === 0}
            onPress={() => setEntered((e) => e.slice(0, -1))}
          />
        </Card>
      ) : null}

      {phase === 'result' && won ? (
        <WinBanner message={t('dispatchMemory.win')} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : null}
      {phase === 'result' && !won ? (
        <>
          <FeedbackBanner
            kind="danger"
            message={t('dispatchMemory.fail', { expected: round.sequence.join(' - ') })}
          />
          <ActionButton label={t('app.tryAgain')} kind="outline" onPress={reset} />
        </>
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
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
