import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';
import { ChevronDown, ChevronUp } from 'lucide-react-native';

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
  BUG_HUNTER_LEVELS,
  type Gate,
  type GateVisitor,
  type RouterRule,
  type RuleCondition,
  evaluateBugRouter,
  moveRule,
} from '@/labs/engine/tryADay';
import { t } from '@/labs/t';
import { bugHunterTheme } from '@/labs/theme/games/bugHunter';
import { radius, space, touchMin } from '@/labs/theme/tokens';

const B = bugHunterTheme.board;
const CONDITIONS: RuleCondition[] = ['isStudent', 'isTeacher', 'hasPass', 'isLate', 'else'];
const GATES: Gate[] = ['Main Gate', 'Office Desk', 'Blocked'];
const GATE_KEY: Record<Gate, string> = { 'Main Gate': 'main', 'Office Desk': 'office', Blocked: 'blocked' };
const GATE_COLOR: Record<Gate, string> = { 'Main Gate': B.gateMain, 'Office Desk': B.gateOffice, Blocked: B.gateBlocked };

type Result = ReturnType<typeof evaluateBugRouter>;

/** Gates across the top; each visitor badge drops into the gate the program sent them to. */
function GateBoard({ visitors, result }: { visitors: GateVisitor[]; result: Result | null }) {
  const W = 340;
  const colW = W / 3;
  const BADGE_H = 38;
  const rows = result
    ? Math.max(1, ...GATES.map((g) => result.results.filter((r) => r.actual === g).length))
    : Math.ceil(visitors.length / 2);
  const H = 70 + rows * (BADGE_H + 8) + 16;

  const badge = (v: GateVisitor, x: number, y: number, w: number, mark?: boolean) => (
    <G key={v.name}>
      <Rect x={x} y={y} width={w} height={BADGE_H} rx={8} fill={B[v.role]} />
      <SvgText x={x + 7} y={y + 16} fontSize={12} fontWeight="bold" fill={B.badgeText}>
        {v.name.split(' (')[0]}
      </SvgText>
      <SvgText x={x + 7} y={y + 31} fontSize={10} fill={B.badgeText}>
        {[t(`bugHunter.roles.${v.role}`), v.late ? t('bugHunter.tagLate') : '', v.hasPass ? t('bugHunter.tagPass') : '']
          .filter(Boolean)
          .join(' · ')}
      </SvgText>
      {mark !== undefined ? (
        <SvgText x={x + w - 12} y={y + 24} fontSize={16} fontWeight="bold" fill={B.badgeText} textAnchor="middle">
          {mark ? '✓' : '✗'}
        </SvgText>
      ) : null}
    </G>
  );

  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <Rect x={0} y={0} width={W} height={H} fill={B.screen} />
      {Array.from({ length: Math.ceil(H / 6) }, (_, i) => (
        <Rect key={i} x={0} y={i * 6} width={W} height={2} fill={B.scanline} />
      ))}
      {GATES.map((g, i) => (
        <G key={g}>
          <Rect x={i * colW + 6} y={10} width={colW - 12} height={40} rx={6} fill={GATE_COLOR[g]} />
          <SvgText x={i * colW + colW / 2} y={35} fontSize={13} fontWeight="bold" fill={B.gateText} textAnchor="middle">
            {t(`bugHunter.gates.${GATE_KEY[g]}`)}
          </SvgText>
        </G>
      ))}
      {result
        ? GATES.flatMap((g, gi) =>
            result.results
              .filter((r) => r.actual === g)
              .map((r, k) => badge(r.visitor, gi * colW + 6, 62 + k * (BADGE_H + 8), colW - 12, r.ok)),
          )
        : visitors.map((v, k) =>
            badge(v, (k % 2) * (W / 2) + 10, 62 + Math.floor(k / 2) * (BADGE_H + 8), W / 2 - 20),
          )}
      {!result ? (
        <SvgText x={W - 8} y={H - 4} fontSize={10} fill={B.prompt} textAnchor="end">
          {t('bugHunter.queue')}
        </SvgText>
      ) : null}
    </Svg>
  );
}

export default function BugHunterScreen() {
  const { colors } = bugHunterTheme; // the screen sits outside its own GameThemeScope
  const levels = useLabLevels('bugHunter', BUG_HUNTER_LEVELS.length);
  const level = BUG_HUNTER_LEVELS[levels.index];
  const [rules, setRules] = useState<RouterRule[]>(() => level.buggyRules.map((r) => ({ ...r })));
  const [result, setResult] = useState<Result | null>(null);

  const pick = (i: number) => {
    levels.setIndex(i);
    setRules(BUG_HUNTER_LEVELS[i].buggyRules.map((r) => ({ ...r })));
    setResult(null);
  };

  const edit = (next: RouterRule[]) => {
    setRules(next);
    setResult(null);
  };

  const cycle = <T,>(list: T[], cur: T) => list[(list.indexOf(cur) + 1) % list.length];

  const onRun = () => {
    const res = evaluateBugRouter(level, rules);
    setResult(res);
    if (res.allPassed) levels.win({ logic: 3, concepts: 2 }, 'tech_hub');
  };

  const condText = (c: RuleCondition) => t(`bugHunter.cond.${c}`);
  const gateText = (g: Gate) => t(`bugHunter.gates.${GATE_KEY[g]}`);

  return (
    <LabScreen labId="bugHunter" title={t('bugHunter.title')} badge={t('bugHunter.badge')}>
      <LevelPicker levels={levels} onPick={pick} titles={BUG_HUNTER_LEVELS.map((l) => l.title)} />

      <Card>
        <HeadingText>{level.title}</HeadingText>
        <BodyText muted>{t('bugHunter.intro')}</BodyText>
        <BodyText>{level.hint}</BodyText>
      </Card>

      <Board
        label={
          result
            ? result.results.map((r) => `${r.visitor.name}: ${gateText(r.actual)}${r.ok ? '' : ', wrong'}`).join('. ')
            : t('bugHunter.boardA11y', { n: level.testCases.length })
        }
      >
        <GateBoard visitors={level.testCases} result={result} />
      </Board>

      <Card>
        <HeadingText>{t('bugHunter.rulesHeading')}</HeadingText>
        <BodyText muted>{t('bugHunter.rulesHelp')}</BodyText>
        <View style={styles.ruleList}>
          {rules.map((r, i) => (
            <View key={r.id} style={[styles.ruleRow, { backgroundColor: colors.sunken, borderColor: colors.border }]}>
              <View style={styles.ruleMain}>
                <Text style={[styles.prefix, { color: colors.primaryText }]}>
                  {r.condition === 'else' ? 'ELSE' : i === 0 ? 'IF' : 'ELSE IF'}
                </Text>
                <Tap
                  accessibilityRole="button"
                  accessibilityLabel={t('bugHunter.condA11y', { n: i + 1, value: condText(r.condition) })}
                  onPress={() => edit(rules.map((x, k) => (k === i ? { ...x, condition: cycle(CONDITIONS, x.condition) } : x)))}
                  style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.secondary }]}
                >
                  <Text style={[styles.pillText, { color: colors.secondaryText }]}>{condText(r.condition)}</Text>
                </Tap>
                <Text style={[styles.prefix, { color: colors.muted }]}>→</Text>
                <Tap
                  accessibilityRole="button"
                  accessibilityLabel={t('bugHunter.targetA11y', { n: i + 1, value: gateText(r.target) })}
                  onPress={() => edit(rules.map((x, k) => (k === i ? { ...x, target: cycle(GATES, x.target) } : x)))}
                  style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.primary }]}
                >
                  <Text style={[styles.pillText, { color: colors.primaryText }]}>{gateText(r.target)}</Text>
                </Tap>
              </View>
              <View style={styles.moveCol}>
                <Tap
                  accessibilityRole="button"
                  accessibilityLabel={t('bugHunter.moveUp', { n: i + 1 })}
                  accessibilityState={{ disabled: i === 0 }}
                  disabled={i === 0}
                  onPress={() => edit(moveRule(rules, i, -1))}
                  style={[styles.moveBtn, { borderColor: colors.border, opacity: i === 0 ? 0.35 : 1 }]}
                >
                  <ChevronUp size={20} color={colors.text} />
                </Tap>
                <Tap
                  accessibilityRole="button"
                  accessibilityLabel={t('bugHunter.moveDown', { n: i + 1 })}
                  accessibilityState={{ disabled: i === rules.length - 1 }}
                  disabled={i === rules.length - 1}
                  onPress={() => edit(moveRule(rules, i, 1))}
                  style={[styles.moveBtn, { borderColor: colors.border, opacity: i === rules.length - 1 ? 0.35 : 1 }]}
                >
                  <ChevronDown size={20} color={colors.text} />
                </Tap>
              </View>
            </View>
          ))}
        </View>
        <ActionButton label={t('bugHunter.runTests')} onPress={onRun} />
      </Card>

      <Card>
        <HeadingText>{t('bugHunter.testInput')}</HeadingText>
        {level.testCases.map((tc, i) => {
          const r = result?.results[i];
          return (
            <View key={tc.name} style={[styles.testRow, { borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.pillText, { color: colors.text }]}>{tc.name}</Text>
                <BodyText muted>{t('bugHunter.expected', { gate: gateText(tc.expectedGate) })}</BodyText>
              </View>
              {r ? (
                <Text style={[styles.pillText, { color: r.ok ? colors.success : colors.danger }]}>
                  {r.ok ? `✓ ${gateText(r.actual)}` : `✗ ${gateText(r.actual)}`}
                </Text>
              ) : null}
            </View>
          );
        })}
      </Card>

      {result?.allPassed ? (
        <WinBanner message={t('bugHunter.win')} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : result ? (
        <FeedbackBanner kind="danger" message={t('bugHunter.fail')} />
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  ruleList: { gap: space[2], marginVertical: space[2] },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    padding: space[2],
    borderRadius: radius.md,
    borderWidth: 1,
  },
  ruleMain: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  moveCol: { gap: 4 },
  moveBtn: {
    width: touchMin,
    height: touchMin - 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prefix: { fontSize: 12, fontWeight: '800' },
  pill: {
    minHeight: touchMin,
    paddingHorizontal: space[3],
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  pillText: { fontSize: 14, fontWeight: '700' },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[2],
    borderBottomWidth: 1,
  },
});
