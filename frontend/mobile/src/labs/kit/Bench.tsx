// Skill Labs v2 instrument kit: the bench screen, experiment list, readouts, steppers, number fields, a results
// table and a graph. Built on the app's own components so labs look like the rest of Rahyaab, not a toy.
import { router, type Href } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native';
import { CircleAlert, CircleCheck, Info } from 'lucide-react-native';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';

import { AppText } from '@/components/AppText';
import { Field, type FieldMessage } from '@/components/Field';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { TextInputBox } from '@/components/TextInputBox';
import { t } from '@/labs/t';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

import type { Point } from './science';
import { benchColors, type BenchColors } from './theme';

export const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

export function useBench(): BenchColors {
  return benchColors[useTheme().scheme];
}

export interface Experiment {
  title: string;
  done: boolean;
}

/** One lab: subject line, title, the list of experiments (all open, any order) and the chosen one below. */
export function BenchScreen({
  title,
  subject,
  experiments,
  current,
  onPick,
  children,
}: {
  title: string;
  subject: string;
  experiments: Experiment[];
  current: number;
  onPick: (i: number) => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const done = experiments.filter((e) => e.done).length;
  return (
    <Screen>
      <Header title={t('app.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/labs' as Href))} />
      <AppText variant="caption" color="muted">
        {subject}
      </AppText>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="caption" color="muted">
        {t('bench.draft')}
      </AppText>
      <View style={[styles.list, { borderColor: colors.border }]} accessibilityRole="tablist">
        <AppText variant="label" style={styles.listHead}>
          {t('bench.progress', { done, total: experiments.length })}
        </AppText>
        {experiments.map((e, i) => {
          const selected = i === current;
          return (
            <Pressable
              key={e.title}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={`${t('bench.experiment', { n: i + 1 })}: ${e.title}, ${t(e.done ? 'bench.done' : 'bench.notDone')}`}
              onPress={() => onPick(i)}
              style={[
                styles.row,
                { borderTopColor: colors.border, backgroundColor: selected ? colors.sunken : 'transparent' },
              ]}
            >
              <AppText variant="label" style={{ fontFamily: MONO, width: 28 }}>
                {String(i + 1).padStart(2, '0')}
              </AppText>
              <AppText variant={selected ? 'label' : 'body'} style={styles.flex}>
                {e.title}
              </AppText>
              <AppText variant="caption" color={e.done ? 'success' : 'muted'}>
                {t(e.done ? 'bench.done' : 'bench.notDone')}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.body}>{children}</View>
    </Screen>
  );
}

/** A result or a hint after the student acts: ok (green), info (plain) or fix (red). Read out when it changes. */
export function Verdict({ tone, text }: { tone: 'ok' | 'info' | 'fix'; text: string }) {
  const { colors } = useTheme();
  const color = tone === 'ok' ? colors.success : tone === 'fix' ? colors.danger : colors.muted;
  const Icon = tone === 'ok' ? CircleCheck : tone === 'fix' ? CircleAlert : Info;
  useEffect(() => AccessibilityInfo.announceForAccessibility(text), [text]);
  return (
    <View accessibilityLiveRegion="polite" style={[styles.verdict, { borderLeftColor: color, backgroundColor: colors.surface }]}>
      <Icon size={20} color={color} accessibilityElementsHidden importantForAccessibility="no" />
      <AppText style={styles.flex}>{text}</AppText>
    </View>
  );
}

/** A notebook section: AIM, METHOD, READINGS, RESULT. */
export function Section({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.section, { borderTopColor: colors.border }]}>
      <AppText variant="caption" color="muted" accessibilityRole="header" style={styles.sectionLabel}>
        {label}
      </AppText>
      {children}
    </View>
  );
}

/** Frame for an apparatus drawing; the label tells a screen reader what it shows. */
export function Apparatus({ label, children }: { label: string; children: ReactNode }) {
  const b = useBench();
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[styles.apparatus, { backgroundColor: b.paper, borderColor: colors.border }]}
    >
      {children}
    </View>
  );
}

/** A digital meter face. */
export function Readout({ label, value, unit, spoken }: { label: string; value: string; unit: string; spoken?: string }) {
  const b = useBench();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value} ${spoken ?? unit}`}
      style={[styles.readout, { backgroundColor: b.face }]}
    >
      <AppText variant="caption" style={{ color: b.faceMuted }}>
        {label}
      </AppText>
      <View style={styles.readoutRow}>
        <AppText style={[styles.readoutValue, { color: b.faceText }]}>{value}</AppText>
        <AppText variant="label" style={{ color: b.faceMuted, fontFamily: MONO }}>
          {unit}
        </AppText>
      </View>
    </View>
  );
}

/** − value + with the adjustable role, so TalkBack swipes up and down change it. */
export function Stepper({
  label,
  value,
  display,
  step,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  step: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const { colors } = useTheme();
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Number(v.toFixed(6)))));
  const button = (sign: 1 | -1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t(sign > 0 ? 'bench.more' : 'bench.less')} ${label}`}
      disabled={sign > 0 ? value >= max : value <= min}
      onPress={() => set(value + sign * step)}
      style={({ pressed }) => [
        styles.stepBtn,
        { borderColor: colors.border, backgroundColor: pressed ? colors.sunken : colors.surface },
      ]}
    >
      <AppText variant="title">{sign > 0 ? '+' : '−'}</AppText>
    </Pressable>
  );
  return (
    <View
      style={styles.stepper}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: display }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))}
    >
      <AppText variant="label" style={styles.flex}>
        {label}
      </AppText>
      {button(-1)}
      <AppText variant="title" style={[styles.stepValue, { fontFamily: MONO }]}>
        {display}
      </AppText>
      {button(1)}
    </View>
  );
}

/** A typed answer with its unit, e.g. "R = [ 466 ] Ω". */
export function NumberField({
  label,
  hint,
  value,
  unit,
  onChange,
  message,
}: {
  label: string;
  hint?: string;
  value: string;
  unit: string;
  onChange: (v: string) => void;
  message?: FieldMessage;
}) {
  return (
    <Field label={label} hint={hint} message={message ?? null}>
      <View style={styles.numberRow}>
        <View style={styles.flex}>
          <TextInputBox
            value={value}
            onChangeText={(v) => onChange(v.replace(',', '.'))}
            keyboardType="decimal-pad"
            accessibilityLabel={`${label}, ${unit}`}
          />
        </View>
        <AppText variant="title" style={{ fontFamily: MONO }}>
          {unit}
        </AppText>
      </View>
    </Field>
  );
}

/** Readings as a notebook table. */
export function ResultsTable({ headers, rows, empty }: { headers: string[]; rows: string[][]; empty: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.table, { borderColor: colors.border }]}>
      <View style={[styles.tr, { backgroundColor: colors.sunken }]} accessible accessibilityRole="header">
        {headers.map((h) => (
          <AppText key={h} variant="caption" style={styles.td}>
            {h}
          </AppText>
        ))}
      </View>
      {rows.length === 0 ? (
        <AppText color="muted" style={styles.emptyRow}>
          {empty}
        </AppText>
      ) : (
        rows.map((r, i) => (
          <View
            key={i}
            style={[styles.tr, { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}
            accessible
            accessibilityLabel={r.map((c, j) => `${headers[j]} ${c}`).join(', ')}
          >
            {r.map((c, j) => (
              <AppText key={j} style={[styles.td, { fontFamily: MONO }]}>
                {c}
              </AppText>
            ))}
          </View>
        ))
      )}
    </View>
  );
}

/** 0, 2, 4 … : a round step giving about five ticks up to max. */
export function niceTicks(max: number): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.999; v += step) out.push(Number(v.toPrecision(10)));
  return out;
}

const fmt = (v: number) => (Math.abs(v) >= 1000 || (v !== 0 && Math.abs(v) < 0.01) ? v.toExponential(0) : String(Number(v.toPrecision(3))));

/** A plotted graph from the origin: points, an optional best-fit line and an optional dashed guide line. */
export function Graph({
  points,
  xLabel,
  yLabel,
  label,
  fit,
  guideY,
  xMax,
  yMax,
}: {
  points: Point[];
  xLabel: string;
  yLabel: string;
  /** What the graph shows, for a screen reader. */
  label: string;
  fit?: { slope: number; intercept: number } | null;
  guideY?: number;
  xMax?: number;
  yMax?: number;
}) {
  const b = useBench();
  const W = 340;
  const H = 240;
  const L = 48;
  const R = 12;
  const T = 14;
  const B = 40;
  const xt = niceTicks(xMax ?? Math.max(0, ...points.map((p) => p.x)));
  const yt = niceTicks(yMax ?? Math.max(0, guideY ?? 0, ...points.map((p) => p.y)));
  const [xm, ym] = [xt[xt.length - 1], yt[yt.length - 1]];
  const X = (v: number) => L + (v / xm) * (W - L - R);
  const Y = (v: number) => H - B - (v / ym) * (H - T - B);
  const fitEnd = fit ? Math.min(xm, fit.slope > 0 ? (ym - fit.intercept) / fit.slope : xm) : 0;
  return (
    <Apparatus label={label}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {xt.map((v) => (
          <G key={`x${v}`}>
            <Line x1={X(v)} y1={T} x2={X(v)} y2={H - B} stroke={b.grid} strokeWidth={1} />
            <SvgText x={X(v)} y={H - B + 14} fontSize={10} fill={b.inkMuted} textAnchor="middle">
              {fmt(v)}
            </SvgText>
          </G>
        ))}
        {yt.map((v) => (
          <G key={`y${v}`}>
            <Line x1={L} y1={Y(v)} x2={W - R} y2={Y(v)} stroke={b.grid} strokeWidth={1} />
            <SvgText x={L - 6} y={Y(v) + 3} fontSize={10} fill={b.inkMuted} textAnchor="end">
              {fmt(v)}
            </SvgText>
          </G>
        ))}
        <Line x1={L} y1={H - B} x2={W - R} y2={H - B} stroke={b.ink} strokeWidth={1.5} />
        <Line x1={L} y1={T} x2={L} y2={H - B} stroke={b.ink} strokeWidth={1.5} />
        <SvgText x={(L + W - R) / 2} y={H - 6} fontSize={11} fill={b.ink} textAnchor="middle">
          {xLabel}
        </SvgText>
        <SvgText x={12} y={(T + H - B) / 2} fontSize={11} fill={b.ink} textAnchor="middle" rotation={-90} origin={`12, ${(T + H - B) / 2}`}>
          {yLabel}
        </SvgText>
        {guideY !== undefined ? (
          <Line x1={L} y1={Y(guideY)} x2={W - R} y2={Y(guideY)} stroke={b.fit} strokeWidth={1} strokeDasharray="5 4" />
        ) : null}
        {fit ? (
          <Line x1={X(0)} y1={Y(fit.intercept)} x2={X(fitEnd)} y2={Y(fit.intercept + fit.slope * fitEnd)} stroke={b.fit} strokeWidth={1.5} />
        ) : null}
        {points.map((p, i) => (
          <G key={i}>
            <Line x1={X(p.x) - 4} y1={Y(p.y) - 4} x2={X(p.x) + 4} y2={Y(p.y) + 4} stroke={b.plot} strokeWidth={2} />
            <Line x1={X(p.x) - 4} y1={Y(p.y) + 4} x2={X(p.x) + 4} y2={Y(p.y) - 4} stroke={b.plot} strokeWidth={2} />
          </G>
        ))}
        {points.length === 0 ? <Circle cx={L} cy={H - B} r={2} fill={b.ink} /> : null}
      </Svg>
    </Apparatus>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { borderWidth: 1, borderRadius: radius.sm, marginTop: space[3], overflow: 'hidden' },
  listHead: { padding: space[3] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: touchMin,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  body: { gap: space[3], marginTop: space[3], paddingBottom: space[5] },
  section: { gap: space[2], borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3] },
  sectionLabel: { textTransform: 'uppercase', letterSpacing: 1.2 },
  verdict: { flexDirection: 'row', gap: space[2], padding: space[3], borderLeftWidth: 4, borderRadius: radius.sm },
  apparatus: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
  readout: { flex: 1, borderRadius: radius.sm, padding: space[3], minWidth: 130 },
  readoutRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[2] },
  readoutValue: { fontFamily: MONO, fontSize: 28, lineHeight: 34 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: touchMin },
  stepBtn: {
    width: touchMin,
    height: touchMin,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { minWidth: 76, textAlign: 'center' },
  numberRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  table: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
  tr: { flexDirection: 'row', paddingHorizontal: space[3], paddingVertical: space[2] },
  td: { flex: 1 },
  emptyRow: { padding: space[3] },
});
