import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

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
} from '@/components/LabUI';
import { SOLAR_LEVELS, type SolarLevel, evaluateSolarGrid } from '@/engine/tryADay';
import { t } from '@/i18n';
import { solarTheme } from '@/theme/games/solar';
import { radius, space, touchMin } from '@/theme/tokens';

const B = solarTheme.board;

/** Parallel circuit: every branch hangs between the same two bus bars, so voltage is shared and currents add. */
function CircuitBoard({ level, switches, tripped }: { level: SolarLevel; switches: Record<string, boolean>; tripped: boolean }) {
  const W = 340;
  const n = level.branches.length;
  const gap = (W - 90) / n;
  const live = (id: string) => !tripped && Boolean(switches[id]);
  const anyLive = level.branches.some((b) => live(b.id));

  return (
    <Svg width="100%" height={230} viewBox={`0 0 ${W} 230`}>
      <Rect x={0} y={0} width={W} height={230} fill={B.paper} />
      {Array.from({ length: 12 }, (_, i) => (
        <Line key={`v${i}`} x1={i * 30} y1={0} x2={i * 30} y2={230} stroke={B.gridLine} strokeWidth={1} />
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <Line key={`h${i}`} x1={0} y1={i * 30} x2={W} y2={i * 30} stroke={B.gridLine} strokeWidth={1} />
      ))}

      {/* Source */}
      <Rect x={14} y={80} width={40} height={70} rx={6} fill={B.source} />
      <SvgText x={34} y={112} fontSize={13} fontWeight="bold" fill={B.paper} textAnchor="middle">
        {level.voltage}V
      </SvgText>
      <SvgText x={34} y={130} fontSize={10} fill={B.paper} textAnchor="middle">
        {t('solar.source')}
      </SvgText>
      <Line x1={34} y1={80} x2={34} y2={30} stroke={anyLive ? B.wireOn : B.bus} strokeWidth={4} />
      <Line x1={34} y1={150} x2={34} y2={205} stroke={anyLive ? B.wireOn : B.bus} strokeWidth={4} />

      {/* Bus bars */}
      <Line x1={34} y1={30} x2={W - 14} y2={30} stroke={anyLive ? B.wireOn : B.bus} strokeWidth={4} />
      <Line x1={34} y1={205} x2={W - 14} y2={205} stroke={anyLive ? B.wireOn : B.bus} strokeWidth={4} />

      {level.branches.map((b, i) => {
        const x = 80 + gap * i + gap / 2;
        const on = live(b.id);
        const wire = on ? B.wireOn : B.wireOff;
        return (
          <G key={b.id}>
            <Line x1={x} y1={30} x2={x} y2={62} stroke={wire} strokeWidth={3} />
            {/* Switch: closed is a straight bar, open is lifted */}
            <Circle cx={x} cy={64} r={3} fill={wire} />
            <Line x1={x} y1={64} x2={switches[b.id] ? x : x + 14} y2={switches[b.id] ? 90 : 84} stroke={wire} strokeWidth={3} />
            <Circle cx={x} cy={90} r={3} fill={wire} />
            <Line x1={x} y1={90} x2={x} y2={112} stroke={wire} strokeWidth={3} />
            <Circle cx={x} cy={134} r={20} fill={on ? B.loadOn : B.load} stroke={wire} strokeWidth={3} />
            <SvgText x={x} y={139} fontSize={12} fontWeight="bold" fill={on ? B.paper : B.label} textAnchor="middle">
              {b.amps}A
            </SvgText>
            <Line x1={x} y1={154} x2={x} y2={205} stroke={wire} strokeWidth={3} />
            {b.required ? (
              <SvgText x={x} y={190} fontSize={14} fill={B.label} textAnchor="middle">
                ★
              </SvgText>
            ) : null}
          </G>
        );
      })}

      {tripped ? (
        <G>
          <Rect x={W / 2 - 80} y={96} width={160} height={40} rx={8} fill={B.gaugeDanger} />
          <SvgText x={W / 2} y={122} fontSize={16} fontWeight="bold" fill={B.paper} textAnchor="middle">
            {t('solar.tripped')}
          </SvgText>
        </G>
      ) : null}
    </Svg>
  );
}

/** Load needle: green up to the safe limit, red beyond it. */
function LoadGauge({ amps, max, target }: { amps: number; max: number; target: number }) {
  const scaleMax = Math.ceil(max * 1.5);
  const cx = 110;
  const cy = 105;
  const r = 80;
  const point = (v: number, rr = r) => {
    const a = Math.PI * (1 - Math.min(v, scaleMax) / scaleMax);
    return { x: cx + rr * Math.cos(a), y: cy - rr * Math.sin(a) };
  };
  const arc = (from: number, to: number) => {
    const p1 = point(from);
    const p2 = point(to);
    return `M ${p1.x} ${p1.y} A ${r} ${r} 0 0 1 ${p2.x} ${p2.y}`;
  };
  const tip = point(amps, r - 12);
  const over = amps > max;

  return (
    <Svg width={220} height={130} viewBox="0 0 220 130">
      <Path d={arc(0, target)} stroke={B.gaugeWarn} strokeWidth={14} fill="none" />
      <Path d={arc(target, max)} stroke={B.gaugeSafe} strokeWidth={14} fill="none" />
      <Path d={arc(max, scaleMax)} stroke={B.gaugeDanger} strokeWidth={14} fill="none" />
      <Line x1={cx} y1={cy} x2={tip.x} y2={tip.y} stroke={over ? B.gaugeDanger : B.needle} strokeWidth={4} strokeLinecap="round" />
      <Circle cx={cx} cy={cy} r={7} fill={B.needle} />
      <SvgText x={cx} y={cy + 22} fontSize={15} fontWeight="bold" fill={B.label} textAnchor="middle">
        {amps} A
      </SvgText>
    </Svg>
  );
}

export default function SolarLabScreen() {
  const levels = useLabLevels('solar', SOLAR_LEVELS.length);
  const level = SOLAR_LEVELS[levels.index];
  const [switches, setSwitches] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState<ReturnType<typeof evaluateSolarGrid> | null>(null);
  const live = evaluateSolarGrid(level, switches);
  const tripped = checked?.status === 'overload';

  const pick = (i: number) => {
    levels.setIndex(i);
    setSwitches({});
    setChecked(null);
  };

  const toggle = (id: string) => {
    setSwitches((prev) => ({ ...prev, [id]: !prev[id] }));
    setChecked(null);
  };

  const onVerify = () => {
    const res = evaluateSolarGrid(level, switches);
    setChecked(res);
    if (res.status === 'stable') levels.win({ concepts: 3, spatial: 1 }, 'solar_grid');
  };

  const onCount = level.branches.filter((b) => switches[b.id]).length;

  return (
    <LabScreen labId="solar" title={t('solar.title')} badge={t('solar.badge')}>
      <LevelPicker levels={levels} onPick={pick} titles={SOLAR_LEVELS.map((l) => l.title)} />

      <Card>
        <HeadingText>{level.title}</HeadingText>
        <BodyText muted>{t('solar.intro')}</BodyText>
      </Card>

      <Board
        label={t('solar.boardA11y', {
          on: onCount,
          total: level.branches.length,
          amps: live.totalAmps,
          max: level.maxAmps,
        })}
      >
        <CircuitBoard level={level} switches={switches} tripped={tripped} />
        <LoadGauge amps={live.totalAmps} max={level.maxAmps} target={level.minTargetAmps} />
      </Board>

      <Card>
        <BodyText muted>
          {t('solar.limits', { target: level.minTargetAmps, max: level.maxAmps, watts: live.watts })}
        </BodyText>
        <BodyText muted>{t('solar.starKey')}</BodyText>
        <SwitchList level={level} switches={switches} onToggle={toggle} />
        {tripped ? (
          <ActionButton label={t('solar.resetBreaker')} kind="secondary" onPress={() => setChecked(null)} />
        ) : (
          <ActionButton label={t('solar.verify')} onPress={onVerify} />
        )}
      </Card>

      {checked?.status === 'stable' ? (
        <WinBanner message={t('solar.win')} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : checked ? (
        <FeedbackBanner kind="danger" message={tripped ? t('solar.overload') : t('solar.under')} />
      ) : null}
    </LabScreen>
  );
}

function SwitchList({
  level,
  switches,
  onToggle,
}: {
  level: SolarLevel;
  switches: Record<string, boolean>;
  onToggle: (id: string) => void;
}) {
  const { colors } = solarTheme; // the screen sits outside its own GameThemeScope
  return (
    <View style={styles.list}>
      {level.branches.map((b) => {
        const on = Boolean(switches[b.id]);
        return (
          <Tap
            key={b.id}
            accessibilityRole="switch"
            accessibilityLabel={`${b.label}, ${t('solar.pulls', { amps: b.amps, watts: b.amps * level.voltage })}`}
            accessibilityState={{ checked: on }}
            onPress={() => onToggle(b.id)}
            style={[
              styles.branchRow,
              { backgroundColor: on ? colors.primary : colors.sunken, borderColor: on ? colors.primary : colors.border },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.branchTitle, { color: on ? colors.onPrimary : colors.text }]}>{b.label}</Text>
              <Text style={[styles.branchSub, { color: on ? colors.onPrimary : colors.muted }]}>
                {t('solar.pulls', { amps: b.amps, watts: b.amps * level.voltage })}
              </Text>
            </View>
            <Text style={[styles.stateTag, { color: on ? colors.onPrimary : colors.text }]}>
              {on ? t('app.on') : t('app.off')}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2], marginVertical: space[2] },
  branchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchMin + 8,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radius.md,
    borderWidth: 1,
    gap: space[2],
  },
  branchTitle: { fontSize: 15, fontWeight: '700' },
  branchSub: { fontSize: 12, fontWeight: '600' },
  stateTag: { fontSize: 14, fontWeight: '800' },
});
