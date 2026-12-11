import { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon, Rect } from 'react-native-svg';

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
import {
  ALGEBRA_LEVELS,
  type ScaleOp,
  type ScaleState,
  type Side,
  applyScaleStep,
  isScaleSolved,
  panWeights,
} from '@/labs/engine/concepts';
import { t } from '@/labs/t';
import { hapticError } from '@/labs/services/feedback';
import { useLabs } from '@/labs/state/LabStore';
import { algebraScaleTheme } from '@/labs/theme/games/algebraScale';
import { radius, space, touchMin } from '@/labs/theme/tokens';

const B = algebraScaleTheme.board;
const BOARD_W = 320;
const ARM = 120;

function sideText(x: number, c: number): string {
  const parts: string[] = [];
  if (x) parts.push(x === 1 ? 'x' : `${x}x`);
  if (c || !x) parts.push(parts.length ? (c < 0 ? `− ${-c}` : `+ ${c}`) : String(c));
  return parts.join(' ');
}

function PanContents({ x, c }: { x: number; c: number }) {
  const units = Math.abs(c);
  return (
    <View style={styles.blockWrap}>
      {Array.from({ length: x }, (_, i) => (
        <View key={`x${i}`} style={[styles.xBox, { backgroundColor: B.xBox }]}>
          <Text style={[styles.boxText, { color: B.xText }]}>x</Text>
        </View>
      ))}
      {c > 0 && units <= 10
        ? Array.from({ length: units }, (_, i) => <View key={`u${i}`} style={[styles.unit, { backgroundColor: B.unit }]} />)
        : null}
      {c > 10 ? (
        <View style={[styles.unitTile, { backgroundColor: B.unit }]}>
          <Text style={[styles.boxText, { color: B.unitText }]}>{c}</Text>
        </View>
      ) : null}
      {c < 0 ? (
        <View style={[styles.unitTile, { backgroundColor: B.negUnit, borderColor: B.negText }]}>
          <Text style={[styles.boxText, { color: B.negText }]}>−{units}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Wooden beam on a brass stand; it tips toward the heavier pan. */
function ScaleBoard({ state, x }: { state: ScaleState; x: number }) {
  const { reduceMotion } = useLabs();
  const w = panWeights(state, x);
  const angle = Math.max(-14, Math.min(14, (w.right - w.left) * 2));
  const [tilt] = useState(() => new Animated.Value(angle));

  useEffect(() => {
    if (reduceMotion) tilt.setValue(angle);
    else Animated.spring(tilt, { toValue: angle, friction: 5, useNativeDriver: true }).start();
  }, [angle, reduceMotion, tilt]);

  const rotate = tilt.interpolate({ inputRange: [-90, 90], outputRange: ['-90deg', '90deg'] });
  const drop = (sign: 1 | -1) =>
    tilt.interpolate({ inputRange: [-14, 14], outputRange: [-sign * ARM * Math.sin((14 * Math.PI) / 180), sign * ARM * Math.sin((14 * Math.PI) / 180)] });

  return (
    <View style={{ width: BOARD_W, height: 250 }}>
      <Svg width={BOARD_W} height={250} style={StyleSheet.absoluteFill}>
        <Rect x={BOARD_W / 2 - 6} y={70} width={12} height={150} fill={B.brass} />
        <Polygon points={`${BOARD_W / 2 - 14},70 ${BOARD_W / 2 + 14},70 ${BOARD_W / 2},50`} fill={B.brassDark} />
        <Rect x={BOARD_W / 2 - 70} y={220} width={140} height={18} rx={6} fill={B.woodDark} />
      </Svg>
      <Animated.View style={[styles.beam, { backgroundColor: B.wood, borderColor: B.woodDark, transform: [{ rotate }] }]} />
      {(['left', 'right'] as const).map((side) => (
        <Animated.View
          key={side}
          style={[
            styles.panHang,
            side === 'left' ? { left: BOARD_W / 2 - ARM - 62 } : { left: BOARD_W / 2 + ARM - 62 },
            { transform: [{ translateY: drop(side === 'left' ? -1 : 1) }] },
          ]}
        >
          <View style={[styles.string, { backgroundColor: B.brassDark }]} />
          <View style={[styles.pan, { borderColor: B.brass, backgroundColor: B.brassDark }]}>
            <PanContents
              x={side === 'left' ? state.leftX : state.rightX}
              c={side === 'left' ? state.leftConst : state.rightConst}
            />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

const OPS: { label: string; a11y: string; op: (side: Side) => ScaleOp }[] = [
  { label: '+1', a11y: 'algebraScale.op.add1', op: (side) => ({ side, kind: 'addConst', amount: 1 }) },
  { label: '−1', a11y: 'algebraScale.op.sub1', op: (side) => ({ side, kind: 'addConst', amount: -1 }) },
  { label: '+x', a11y: 'algebraScale.op.addX', op: (side) => ({ side, kind: 'addX', amount: 1 }) },
  { label: '−x', a11y: 'algebraScale.op.subX', op: (side) => ({ side, kind: 'addX', amount: -1 }) },
  { label: '÷2', a11y: 'algebraScale.op.div2', op: (side) => ({ side, kind: 'divide', divisor: 2 }) },
  { label: '÷3', a11y: 'algebraScale.op.div3', op: (side) => ({ side, kind: 'divide', divisor: 3 }) },
];

export default function AlgebraScaleScreen() {
  const { colors } = algebraScaleTheme; // the screen sits outside its own GameThemeScope
  const levels = useLabLevels('algebraScale', ALGEBRA_LEVELS.length);
  const level = ALGEBRA_LEVELS[levels.index];
  const [history, setHistory] = useState<ScaleState[]>([level.initial]);
  const [side, setSide] = useState<Side>('left');
  const [refused, setRefused] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const scale = history[history.length - 1];
  const solved = isScaleSolved(scale, level.solution);
  const w = panWeights(scale, level.solution);

  const pick = (i: number) => {
    levels.setIndex(i);
    setHistory([ALGEBRA_LEVELS[i].initial]);
    setSide('left');
    setRefused(false);
    setShowHint(false);
  };

  const step = (op: ScaleOp) => {
    if (solved.solved) return;
    const next = applyScaleStep(scale, op);
    if (!next) {
      hapticError();
      setRefused(true);
      return;
    }
    setRefused(false);
    setHistory((h) => [...h, next]);
    if (isScaleSolved(next, level.solution).solved) levels.win({ concepts: 3, logic: 1 }, 'science_lab');
  };

  const equation = `${sideText(scale.leftX, scale.leftConst)} ${w.left === w.right ? '=' : '≠'} ${sideText(scale.rightX, scale.rightConst)}`;

  return (
    <LabScreen labId="algebraScale" title={t('algebraScale.title')} badge={t('algebraScale.badge')}>
      <LevelPicker levels={levels} onPick={pick} titles={ALGEBRA_LEVELS.map((l) => l.equationLabel)} />

      <Card>
        <HeadingText>
          {level.title}: {level.equationLabel}
        </HeadingText>
        <BodyText muted>{t('algebraScale.intro')}</BodyText>
      </Card>

      <Board label={t('algebraScale.boardA11y', { equation, state: w.left === w.right ? t('algebraScale.level') : t('algebraScale.tipped') })}>
        <ScaleBoard state={scale} x={level.solution} />
        <Text style={[styles.equation, { color: colors.text }]}>{equation}</Text>
      </Board>

      {w.left !== w.right ? <FeedbackBanner kind="info" message={t('algebraScale.tippedHelp')} /> : null}
      {refused ? <BodyText muted>{t('algebraScale.refused')}</BodyText> : null}

      <Card>
        <Text style={[styles.label, { color: colors.text }]}>{t('algebraScale.choosePan')}</Text>
        <View style={styles.row}>
          {(['left', 'right'] as const).map((s) => (
            <View key={s} style={styles.half}>
              <Tap
                accessibilityRole="radio"
                accessibilityLabel={t(`algebraScale.${s}Pan`)}
                accessibilityState={{ selected: side === s }}
                onPress={() => setSide(s)}
                style={[
                  styles.sideBtn,
                  { backgroundColor: side === s ? colors.primary : colors.sunken, borderColor: side === s ? colors.primary : colors.border },
                ]}
              >
                <Text style={[styles.sideText, { color: side === s ? colors.onPrimary : colors.text }]}>
                  {t(`algebraScale.${s}Pan`)}
                </Text>
              </Tap>
            </View>
          ))}
        </View>
        <View style={styles.opGrid}>
          {OPS.map((o) => (
            <View key={o.label} style={styles.third}>
              <ActionButton
                label={o.label}
                kind="secondary"
                accessibilityLabel={t(o.a11y, { pan: t(`algebraScale.${side}Pan`) })}
                onPress={() => step(o.op(side))}
              />
            </View>
          ))}
        </View>
        <View style={styles.row}>
          <View style={styles.third}>
            <ActionButton label={t('algebraScale.undo')} kind="outline" disabled={history.length < 2} onPress={() => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h))} />
          </View>
          <View style={styles.third}>
            <ActionButton label={t('app.reset')} kind="outline" onPress={() => pick(levels.index)} />
          </View>
          <View style={styles.third}>
            <ActionButton label={t('app.hint')} kind="outline" onPress={() => setShowHint((v) => !v)} />
          </View>
        </View>
      </Card>

      {showHint ? <FeedbackBanner kind="info" message={t('algebraScale.hintText')} /> : null}

      {solved.solved && solved.value !== null ? (
        <WinBanner message={t('algebraScale.win', { value: solved.value })} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  beam: {
    position: 'absolute',
    top: 64,
    left: BOARD_W / 2 - ARM - 10,
    width: ARM * 2 + 20,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  panHang: { position: 'absolute', top: 70, width: 124, alignItems: 'center' },
  string: { width: 2, height: 30 },
  pan: {
    width: 124,
    minHeight: 70,
    padding: 6,
    borderRadius: 12,
    borderWidth: 3,
    justifyContent: 'center',
  },
  blockWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center', alignItems: 'center' },
  xBox: { width: 26, height: 26, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  unit: { width: 12, height: 12, borderRadius: 3 },
  unitTile: { minWidth: 34, height: 26, paddingHorizontal: 6, borderRadius: 5, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  boxText: { fontSize: 14, fontWeight: '800' },
  equation: { fontSize: 22, fontWeight: '800', paddingVertical: space[2] },
  label: { fontSize: 14, fontWeight: '700' },
  row: { flexDirection: 'row', gap: space[2], justifyContent: 'space-between' },
  half: { flex: 1 },
  third: { width: '31%' },
  opGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], justifyContent: 'space-between' },
  sideBtn: { minHeight: touchMin, borderRadius: radius.md, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  sideText: { fontSize: 15, fontWeight: '800' },
});
