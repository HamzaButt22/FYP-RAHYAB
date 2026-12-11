import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';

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
import { CHEM_REACTIONS, type MoleculeSpec, countReactionAtoms, isReactionBalanced } from '@/labs/engine/concepts';
import { t } from '@/labs/t';
import { chemBalanceTheme } from '@/labs/theme/games/chemBalance';
import { radius, space, touchMin } from '@/labs/theme/tokens';

const B = chemBalanceTheme.board as Record<string, string>;
const CELL = 58;
const R = 9;

/** One molecule: the first atom in the middle, the rest bonded around it. */
function Cluster({ mol, cx, cy }: { mol: MoleculeSpec; cx: number; cy: number }) {
  const atoms = Object.entries(mol.atoms).flatMap(([el, n]) => Array<string>(n).fill(el));
  const pos =
    atoms.length === 1
      ? [{ x: cx, y: cy }]
      : atoms.length === 2
        ? [{ x: cx - R, y: cy }, { x: cx + R, y: cy }]
        : atoms.map((_, i) =>
            i === 0
              ? { x: cx, y: cy }
              : {
                  x: cx + Math.cos((2 * Math.PI * (i - 1)) / (atoms.length - 1) - Math.PI / 2) * (R * 1.9),
                  y: cy + Math.sin((2 * Math.PI * (i - 1)) / (atoms.length - 1) - Math.PI / 2) * (R * 1.9),
                },
          );
  return (
    <G>
      {pos.slice(1).map((p, i) => (
        <Line key={`b${i}`} x1={pos[0].x} y1={pos[0].y} x2={p.x} y2={p.y} stroke={B.bond} strokeWidth={3} />
      ))}
      {atoms.map((el, i) => (
        <G key={i}>
          <Circle cx={pos[i].x} cy={pos[i].y} r={R} fill={B[el]} stroke={B.atomEdge} strokeWidth={1} />
          <SvgText x={pos[i].x} y={pos[i].y + 3.5} fontSize={el.length > 1 ? 8 : 10} fontWeight="bold" fill={B[`${el}_text`]} textAnchor="middle">
            {el}
          </SvgText>
        </G>
      ))}
    </G>
  );
}

function Tray({ molecules, counts }: { molecules: MoleculeSpec[]; counts: number[] }) {
  const W = 340;
  const perRow = Math.floor((W - 10) / CELL);
  const items = molecules.flatMap((mol, i) => Array.from({ length: counts[i] }, () => mol));
  const rows = Math.max(1, Math.ceil(items.length / perRow));
  const H = rows * CELL + 12;
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <Rect x={2} y={2} width={W - 4} height={H - 4} rx={14} fill={B.tray} stroke={B.trayEdge} strokeWidth={2} />
      {items.map((mol, k) => (
        <Cluster key={k} mol={mol} cx={10 + CELL / 2 + (k % perRow) * CELL} cy={6 + CELL / 2 + Math.floor(k / perRow) * CELL} />
      ))}
    </Svg>
  );
}

export default function ChemBalanceScreen() {
  const { colors } = chemBalanceTheme; // the screen sits outside its own GameThemeScope
  const levels = useLabLevels('chemBalance', CHEM_REACTIONS.length);
  const rxn = CHEM_REACTIONS[levels.index];
  const [leftCounts, setLeftCounts] = useState<number[]>(() => rxn.reactants.map(() => 1));
  const [rightCounts, setRightCounts] = useState<number[]>(() => rxn.products.map(() => 1));
  const [checked, setChecked] = useState<boolean | null>(null);

  const counts = countReactionAtoms(rxn, leftCounts, rightCounts);
  const elements = Array.from(new Set([...Object.keys(counts.left), ...Object.keys(counts.right)]));

  const pick = (i: number) => {
    levels.setIndex(i);
    setLeftCounts(CHEM_REACTIONS[i].reactants.map(() => 1));
    setRightCounts(CHEM_REACTIONS[i].products.map(() => 1));
    setChecked(null);
  };

  const adjust = (side: 'left' | 'right', pos: number, delta: number) => {
    const updater = (arr: number[]) => arr.map((v, i) => (i === pos ? Math.max(1, Math.min(6, v + delta)) : v));
    if (side === 'left') setLeftCounts(updater);
    else setRightCounts(updater);
    setChecked(null);
  };

  const onVerify = () => {
    const ok = isReactionBalanced(counts);
    setChecked(ok);
    if (ok) levels.win({ concepts: 3 }, 'science_lab');
  };

  const steppers = (side: 'left' | 'right', mols: MoleculeSpec[], vals: number[]) =>
    mols.map((mol, i) => (
      <View key={mol.formula} style={[styles.molRow, { backgroundColor: colors.sunken }]}>
        <Text style={[styles.molLabel, { color: colors.text }]}>
          {vals[i]} × {mol.formula}
        </Text>
        <View style={styles.steppers}>
          <Tap
            accessibilityRole="button"
            accessibilityLabel={t('chemBalance.less', { formula: mol.formula })}
            onPress={() => adjust(side, i, -1)}
            style={[styles.stepBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.stepText, { color: colors.text }]}>−</Text>
          </Tap>
          <Tap
            accessibilityRole="button"
            accessibilityLabel={t('chemBalance.more', { formula: mol.formula })}
            onPress={() => adjust(side, i, 1)}
            style={[styles.stepBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
          >
            <Text style={[styles.stepText, { color: colors.onPrimary }]}>+</Text>
          </Tap>
        </View>
      </View>
    ));

  const trayLabel = (mols: MoleculeSpec[], vals: number[]) => mols.map((m, i) => `${vals[i]} ${m.formula}`).join(', ');

  return (
    <LabScreen labId="chemBalance" title={t('chemBalance.title')} badge={t('chemBalance.badge')}>
      <LevelPicker levels={levels} onPick={pick} titles={CHEM_REACTIONS.map((r) => r.title)} />

      <Card>
        <HeadingText>{rxn.title}</HeadingText>
        <BodyText muted>{t('chemBalance.intro')}</BodyText>
        <BodyText muted>{rxn.note}</BodyText>
      </Card>

      <Text style={[styles.trayTitle, { color: colors.text }]}>{t('chemBalance.reactants')}</Text>
      <Board label={trayLabel(rxn.reactants, leftCounts)}>
        <Tray molecules={rxn.reactants} counts={leftCounts} />
      </Board>
      <Text style={[styles.arrow, { color: colors.primaryText }]}>↓</Text>
      <Text style={[styles.trayTitle, { color: colors.text }]}>{t('chemBalance.products')}</Text>
      <Board label={trayLabel(rxn.products, rightCounts)}>
        <Tray molecules={rxn.products} counts={rightCounts} />
      </Board>

      <Card>
        {steppers('left', rxn.reactants, leftCounts)}
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        {steppers('right', rxn.products, rightCounts)}

        <HeadingText>{t('chemBalance.atoms')}</HeadingText>
        <View style={styles.atomRow}>
          {elements.map((el) => {
            const l = counts.left[el] ?? 0;
            const r = counts.right[el] ?? 0;
            const eq = l === r && l > 0;
            return (
              <View
                key={el}
                accessible
                accessibilityLabel={t('chemBalance.atomA11y', { el, l, r })}
                style={[styles.atomBadge, { backgroundColor: colors.sunken, borderColor: eq ? colors.success : colors.border }]}
              >
                <Text style={[styles.molLabel, { color: eq ? colors.success : colors.text }]}>
                  {el}: {l} {eq ? '=' : '≠'} {r}
                </Text>
              </View>
            );
          })}
        </View>

        <ActionButton label={t('app.check')} onPress={onVerify} />
      </Card>

      {checked ? (
        <WinBanner message={t('chemBalance.win')} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : checked === false ? (
        <FeedbackBanner kind="danger" message={t('chemBalance.fail')} />
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  trayTitle: { fontSize: 14, fontWeight: '800' },
  arrow: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  molRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space[3],
    borderRadius: radius.md,
  },
  molLabel: { fontSize: 16, fontWeight: '800' },
  steppers: { flexDirection: 'row', gap: space[2] },
  stepBtn: {
    width: touchMin,
    height: touchMin,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 20, fontWeight: '800' },
  divider: { height: 1, marginVertical: space[1] },
  atomRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginVertical: space[2] },
  atomBadge: { paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.md, borderWidth: 2 },
});
