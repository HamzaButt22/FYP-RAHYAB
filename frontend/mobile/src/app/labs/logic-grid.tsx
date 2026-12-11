import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';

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
import { BOOLEAN_VAULT_LEVELS, type SwitchMap, evaluateBooleanVault } from '@/labs/engine/cognitive';
import { t } from '@/labs/t';
import { logicGridTheme } from '@/labs/theme/games/logicGrid';
import { radius, space } from '@/labs/theme/tokens';

const B = logicGridTheme.board;
const OFF: SwitchMap = { A: false, B: false, C: false };

/** Vault door: three lamps show the switches; one bolt per rule turns green or red after a check. */
function VaultDoor({ switches, bolts, open }: { switches: SwitchMap; bolts: (boolean | null)[]; open: boolean }) {
  const W = 340;
  const cx = W / 2;
  return (
    <Svg width="100%" height={200} viewBox={`0 0 ${W} 200`}>
      <Rect x={0} y={0} width={W} height={200} fill={B.dial} />
      <Circle cx={cx} cy={100} r={88} fill={B.door} stroke={B.doorEdge} strokeWidth={6} />
      <Circle cx={cx} cy={100} r={58} fill={B.dial} stroke={B.doorEdge} strokeWidth={2} />
      {(['A', 'B', 'C'] as const).map((k, i) => (
        <G key={k}>
          <Circle cx={cx - 34 + i * 34} cy={92} r={13} fill={switches[k] ? B.dialMark : B.bolt} />
          <SvgText x={cx - 34 + i * 34} y={97} fontSize={13} fontWeight="bold" fill={B.dial} textAnchor="middle">
            {k}
          </SvgText>
        </G>
      ))}
      <SvgText x={cx} y={130} fontSize={14} fontWeight="bold" fill={open ? B.boltOpen : B.dialMark} textAnchor="middle">
        {open ? t('logicGrid.open') : t('logicGrid.locked')}
      </SvgText>
      {bolts.map((ok, i) => {
        const a = (Math.PI * 2 * i) / bolts.length - Math.PI / 2;
        return (
          <Rect
            key={i}
            x={cx + Math.cos(a) * 74 - 9}
            y={100 + Math.sin(a) * 74 - 9}
            width={18}
            height={18}
            rx={4}
            fill={ok === null ? B.bolt : ok ? B.boltOpen : B.boltShut}
          />
        );
      })}
    </Svg>
  );
}

export default function LogicGridScreen() {
  const { colors } = logicGridTheme; // the screen sits outside its own GameThemeScope
  const levels = useLabLevels('logicGrid', BOOLEAN_VAULT_LEVELS.length);
  const level = BOOLEAN_VAULT_LEVELS[levels.index];
  const [switches, setSwitches] = useState<SwitchMap>(OFF);
  const [submitted, setSubmitted] = useState(false);
  const evalResult = evaluateBooleanVault(level, switches);
  const won = submitted && evalResult.allSatisfied;

  const pick = (i: number) => {
    levels.setIndex(i);
    setSwitches(OFF);
    setSubmitted(false);
  };

  const toggle = (key: keyof SwitchMap) => {
    setSwitches((prev) => ({ ...prev, [key]: !prev[key] }));
    setSubmitted(false);
  };

  const onCheck = () => {
    setSubmitted(true);
    if (evalResult.allSatisfied) levels.win({ logic: 3 }, 'logic_tower');
  };

  return (
    <LabScreen labId="logicGrid" title={t('logicGrid.title')} badge={t('logicGrid.badge')}>
      <LevelPicker levels={levels} onPick={pick} titles={BOOLEAN_VAULT_LEVELS.map((l) => l.title)} />

      <Board
        label={t('logicGrid.boardA11y', {
          on: (['A', 'B', 'C'] as const).filter((k) => switches[k]).join(', ') || t('logicGrid.none'),
        })}
      >
        <VaultDoor
          switches={switches}
          bolts={evalResult.ruleResults.map((r) => (submitted ? r.ok : null))}
          open={won}
        />
      </Board>

      <Card>
        <HeadingText>{level.title}</HeadingText>
        <BodyText muted>{t('logicGrid.intro')}</BodyText>

        <View style={styles.switchRow}>
          {(['A', 'B', 'C'] as const).map((k) => {
            const on = switches[k];
            return (
              <Tap
                key={k}
                accessibilityRole="switch"
                accessibilityLabel={t('logicGrid.switchA11y', { k })}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(k)}
                style={[
                  styles.switchBtn,
                  { backgroundColor: on ? colors.primary : colors.sunken, borderColor: on ? colors.primary : colors.border },
                ]}
              >
                <Text style={[styles.switchLetter, { color: on ? colors.onPrimary : colors.text }]}>{k}</Text>
                <Text style={[styles.switchState, { color: on ? colors.onPrimary : colors.muted }]}>
                  {on ? t('app.on') : t('app.off')}
                </Text>
              </Tap>
            );
          })}
        </View>

        <HeadingText>{t('logicGrid.rulesHeading')}</HeadingText>
        <View style={styles.ruleList}>
          {evalResult.ruleResults.map((r) => (
            <View
              key={r.id}
              style={[
                styles.ruleRow,
                {
                  backgroundColor: colors.sunken,
                  borderColor: submitted ? (r.ok ? colors.success : colors.danger) : colors.border,
                },
              ]}
            >
              <Text style={[styles.ruleText, { color: colors.text }]}>{r.label}</Text>
              {submitted ? (
                <Text style={[styles.ruleStatus, { color: r.ok ? colors.success : colors.danger }]}>
                  {r.ok ? t('logicGrid.pass') : t('logicGrid.fail_short')}
                </Text>
              ) : null}
            </View>
          ))}
        </View>

        <ActionButton label={t('app.check')} onPress={onCheck} />
      </Card>

      {won ? (
        <WinBanner message={t('logicGrid.win')} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : submitted ? (
        <FeedbackBanner kind="danger" message={t('logicGrid.fail')} />
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', gap: space[3], marginVertical: space[2] },
  switchBtn: {
    flex: 1,
    minHeight: 76,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  switchLetter: { fontSize: 22, fontWeight: '800' },
  switchState: { fontSize: 13, fontWeight: '700' },
  ruleList: { gap: space[2], marginVertical: space[2] },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    gap: space[2],
  },
  ruleText: { fontSize: 14, fontWeight: '600', flex: 1 },
  ruleStatus: { fontSize: 12, fontWeight: '800' },
});
