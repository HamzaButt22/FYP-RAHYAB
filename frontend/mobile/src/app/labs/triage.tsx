import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';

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
import { TRIAGE_CASES, type TriageCase, evaluateTriageCase } from '@/labs/engine/tryADay';
import { t } from '@/labs/t';
import { triageTheme } from '@/labs/theme/games/triage';
import { radius, space, touchMin } from '@/labs/theme/tokens';

const B = triageTheme.board;

/** Bedside monitor: a faster pulse packs the heartbeats closer together. */
function VitalsMonitor({ monitor }: { monitor: TriageCase['monitor'] }) {
  const W = 340;
  const traceW = 220;
  const beatGap = Math.max(22, (traceW * 60) / monitor.pulse / 2.2);
  let d = 'M 10 70';
  for (let x = 10; x + beatGap <= traceW; x += beatGap) {
    d += ` L ${x + beatGap * 0.35} 70 L ${x + beatGap * 0.45} 52 L ${x + beatGap * 0.52} 96 L ${x + beatGap * 0.6} 30 L ${x + beatGap * 0.68} 70 L ${x + beatGap} 70`;
  }
  const hot = monitor.temp >= 38;
  const fast = monitor.pulse >= 100;
  const lowO2 = monitor.spo2 !== undefined && monitor.spo2 < 95;
  const row = (y: number, label: string, value: string, warn: boolean) => (
    <>
      <SvgText x={traceW + 20} y={y} fontSize={11} fill={B.screenText}>
        {label}
      </SvgText>
      <SvgText x={traceW + 20} y={y + 22} fontSize={20} fontWeight="bold" fill={warn ? B.warn : B.ok}>
        {value}
      </SvgText>
    </>
  );

  return (
    <Svg width="100%" height={150} viewBox={`0 0 ${W} 150`}>
      <Rect x={4} y={4} width={W - 8} height={142} rx={14} fill={B.monitor} stroke={B.monitorEdge} strokeWidth={3} />
      <Path d={d} stroke={B.ecg} strokeWidth={2.5} fill="none" />
      {row(32, t('triage.pulse'), `${monitor.pulse}`, fast)}
      {row(78, t('triage.temp'), `${monitor.temp}°`, hot)}
      {monitor.spo2 !== undefined ? row(124, t('triage.oxygen'), `${monitor.spo2}%`, lowO2) : null}
      <Rect x={20} y={116} width={20} height={6} fill={B.cross} />
      <Rect x={27} y={109} width={6} height={20} fill={B.cross} />
    </Svg>
  );
}

export default function TriageScreen() {
  const levels = useLabLevels('triage', TRIAGE_CASES.length);
  const c = TRIAGE_CASES[levels.index];
  const [checkId, setCheckId] = useState<string | null>(null);
  const [careId, setCareId] = useState<string | null>(null);
  const [res, setRes] = useState<{ passed: boolean; feedback: string } | null>(null);
  const { colors } = triageTheme; // the screen sits outside its own GameThemeScope

  const pick = (i: number) => {
    levels.setIndex(i);
    setCheckId(null);
    setCareId(null);
    setRes(null);
  };

  const onSubmit = () => {
    if (!checkId || !careId) return;
    const out = evaluateTriageCase(c, checkId, careId);
    setRes(out);
    if (out.passed) levels.win({ concepts: 2, readiness: 2 }, 'clinic_wing');
  };

  const options = (
    list: { id: string; label: string }[],
    selectedId: string | null,
    onSelect: (id: string) => void,
    tone: 'primary' | 'secondary',
  ) =>
    list.map((opt) => {
      const selected = selectedId === opt.id;
      const bg = tone === 'primary' ? colors.primary : colors.secondary;
      const fg = tone === 'primary' ? colors.onPrimary : colors.onSecondary;
      return (
        <Tap
          key={opt.id}
          accessibilityRole="radio"
          accessibilityLabel={opt.label}
          accessibilityState={{ selected }}
          onPress={() => {
            onSelect(opt.id);
            setRes(null);
          }}
          style={[
            styles.optBtn,
            { backgroundColor: selected ? bg : colors.sunken, borderColor: selected ? bg : colors.border },
          ]}
        >
          <Text style={[styles.optText, { color: selected ? fg : colors.text }]}>{opt.label}</Text>
        </Tap>
      );
    });

  return (
    <LabScreen labId="triage" title={t('triage.title')} badge={t('triage.badge')}>
      <LevelPicker levels={levels} onPick={pick} titles={TRIAGE_CASES.map((x) => x.patient)} />

      <Card>
        <HeadingText>{c.patient}</HeadingText>
        <BodyText muted>{t('triage.intro')}</BodyText>
      </Card>

      <Board label={t('triage.boardA11y', { vitals: c.vitals.join('. ') })}>
        <VitalsMonitor monitor={c.monitor} />
      </Board>

      <Card>
        <View style={[styles.vitalsBox, { backgroundColor: colors.sunken }]}>
          <Text style={[styles.label, { color: colors.primaryText }]}>{t('triage.vitals')}</Text>
          {c.vitals.map((v) => (
            <BodyText key={v}>• {v}</BodyText>
          ))}
        </View>
        <HeadingText>{t('triage.pickCheck')}</HeadingText>
        {options(c.checks, checkId, setCheckId, 'secondary')}
        <HeadingText>{t('triage.pickCare')}</HeadingText>
        {options(c.careOptions, careId, setCareId, 'primary')}
        <ActionButton label={t('app.check')} disabled={!checkId || !careId} onPress={onSubmit} />
      </Card>

      {res?.passed ? (
        <WinBanner message={`${t('triage.win')} ${res.feedback}`} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : res ? (
        <FeedbackBanner kind="danger" message={t('triage.wrong')} />
      ) : null}
      <BodyText muted>{t('triage.safety')}</BodyText>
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
