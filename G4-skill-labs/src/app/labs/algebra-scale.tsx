import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen } from '@/components/LabUI';
import { ALGEBRA_LEVELS, type ScaleOp, applyScaleStep, isScaleSolved } from '@/engine/concepts';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

function PanView({ label, xCount, constVal }: { label: string; xCount: number; constVal: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.pan, { backgroundColor: colors.sunken, borderColor: colors.border }]}>
      <Text style={[styles.panTitle, { color: colors.muted }]}>{label}</Text>
      <View style={styles.blockWrap}>
        {Array.from({ length: Math.max(0, xCount) }).map((_, i) => (
          <View key={`x-${i}`} style={[styles.xBox, { backgroundColor: colors.primary }]}>
            <Text style={[styles.boxText, { color: colors.onPrimary }]}>x</Text>
          </View>
        ))}
        {constVal !== 0 ? (
          <View style={[styles.constBox, { backgroundColor: colors.secondary }]}>
            <Text style={[styles.boxText, { color: colors.onSecondary }]}>{constVal > 0 ? `+${constVal}` : constVal}</Text>
          </View>
        ) : xCount === 0 ? (
          <Text style={[styles.zeroText, { color: colors.muted }]}>0</Text>
        ) : null}
      </View>
    </View>
  );
}

export default function AlgebraScaleScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const [idx, setIdx] = useState(0);
  const level = ALGEBRA_LEVELS[idx];
  const [scale, setScale] = useState(level.initial);
  const [showHint, setShowHint] = useState(false);

  const solved = isScaleSolved(scale);

  const step = (op: ScaleOp) => {
    const next = applyScaleStep(scale, op);
    setScale(next);
    if (isScaleSolved(next).solved) {
      completeLab('algebraScale', { concepts: 14, logic: 6 }, 'science_lab');
    }
  };

  const resetLevel = (nextIdx = idx) => {
    setIdx(nextIdx);
    setScale(ALGEBRA_LEVELS[nextIdx].initial);
    setShowHint(false);
  };

  return (
    <LabScreen title={t('algebraScale.title')} badge={t('algebraScale.badge')}>
      <Card>
        <HeadingText>
          {level.title}: {level.equationLabel}
        </HeadingText>
        <BodyText muted>{t('algebraScale.intro')}</BodyText>
      </Card>

      <Card>
        <View style={styles.scaleRow}>
          <PanView label={t('algebraScale.leftPan')} xCount={scale.leftX} constVal={scale.leftConst} />
          <Text style={[styles.eqSign, { color: colors.text }]}>=</Text>
          <PanView label={t('algebraScale.rightPan')} xCount={scale.rightX} constVal={scale.rightConst} />
        </View>

        <View style={styles.btnGrid}>
          <View style={styles.half}>
            <ActionButton label="− 1 from both" kind="outline" onPress={() => step({ kind: 'addConst', amount: -1 })} />
          </View>
          <View style={styles.half}>
            <ActionButton label="− 2 from both" kind="outline" onPress={() => step({ kind: 'addConst', amount: -2 })} />
          </View>
          <View style={styles.half}>
            <ActionButton label="− 1x from both" kind="secondary" onPress={() => step({ kind: 'addX', amount: -1 })} />
          </View>
          <View style={styles.half}>
            <ActionButton label="÷ 2 both sides" kind="primary" onPress={() => step({ kind: 'divideBy', divisor: 2 })} />
          </View>
        </View>

        <View style={styles.utilRow}>
          <ActionButton label={t('app.hint')} kind="outline" onPress={() => setShowHint((v) => !v)} />
          <ActionButton label={t('app.reset')} kind="outline" onPress={() => resetLevel(idx)} />
        </View>
      </Card>

      {showHint ? <FeedbackBanner kind="info" message={t('algebraScale.hintText')} /> : null}

      {solved.solved && solved.value !== null ? (
        <>
          <FeedbackBanner
            kind="success"
            message={t('algebraScale.win', { value: solved.value })}
            onContinue={() => router.back()}
          />
          <ActionButton
            label={t('app.nextStep')}
            kind="outline"
            onPress={() => resetLevel((idx + 1) % ALGEBRA_LEVELS.length)}
          />
        </>
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  scaleRow: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginVertical: space[2] },
  pan: { flex: 1, minHeight: 110, padding: space[2], borderRadius: radius.md, borderWidth: 1, gap: space[2] },
  panTitle: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  blockWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', alignItems: 'center' },
  xBox: { width: 34, height: 34, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  constBox: { paddingHorizontal: 10, height: 34, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  boxText: { fontSize: 15, fontWeight: '800' },
  zeroText: { fontSize: 18, fontWeight: '700' },
  eqSign: { fontSize: 24, fontWeight: '800' },
  btnGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], justifyContent: 'space-between', marginTop: space[2] },
  half: { width: '48%' },
  utilRow: { flexDirection: 'row', gap: space[2], justifyContent: 'flex-end', marginTop: space[2] },
});
