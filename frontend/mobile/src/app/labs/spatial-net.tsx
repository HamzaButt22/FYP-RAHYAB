import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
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
  type Grid,
  SPATIAL_PUZZLES,
  countCubes,
  isMirrorOnly,
  rotate90,
} from '@/labs/engine/cognitive';
import { t } from '@/labs/t';
import { useLabs } from '@/labs/state/LabStore';
import { spatialNetTheme } from '@/labs/theme/games/spatialNet';
import { radius, space, touchMin } from '@/labs/theme/tokens';

const B = spatialNetTheme.board;

function GridSvg({ grid, cell = 22, fill = B.cell }: { grid: Grid; cell?: number; fill?: string }) {
  const rows = grid.length;
  const cols = Math.max(...grid.map((r) => r.length));
  return (
    <Svg width={cols * cell + 2} height={rows * cell + 2}>
      {grid.flatMap((row, r) =>
        row.map((v, c) => (
          <Rect
            key={`${r}-${c}`}
            x={c * cell + 1}
            y={r * cell + 1}
            width={cell - 2}
            height={cell - 2}
            rx={3}
            fill={v ? fill : B.cellOff}
            stroke={v ? B.edge : B.cellEdge}
            strokeWidth={v ? 1.5 : 1}
          />
        )),
      )}
    </Svg>
  );
}

/** Isometric cube stack, drawn back to front so nearer cubes hide the ones behind. */
function IsoStack({ heights }: { heights: Grid }) {
  const s = 30;
  const dx = s * 0.866;
  const dy = s * 0.5;
  const rows = heights.length;
  const cols = heights[0].length;
  const maxH = Math.max(...heights.flat());
  const W = (rows + cols) * dx + 20;
  const H = (rows + cols) * dy + maxH * s + 20;
  const ox = rows * dx + 10;
  const oy = maxH * s + 10;
  const cubes: React.ReactElement[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (let z = 0; z < heights[r][c]; z++) {
        const x = ox + (c - r) * dx;
        const y = oy + (c + r) * dy - z * s;
        const top = `${x},${y} ${x + dx},${y + dy} ${x},${y + 2 * dy} ${x - dx},${y + dy}`;
        const left = `${x - dx},${y + dy} ${x},${y + 2 * dy} ${x},${y + 2 * dy + s} ${x - dx},${y + dy + s}`;
        const right = `${x + dx},${y + dy} ${x},${y + 2 * dy} ${x},${y + 2 * dy + s} ${x + dx},${y + dy + s}`;
        cubes.push(
          <Polygon key={`${r}${c}${z}t`} points={top} fill={B.cubeTop} stroke={B.edge} strokeWidth={1.2} />,
          <Polygon key={`${r}${c}${z}l`} points={left} fill={B.cubeLeft} stroke={B.edge} strokeWidth={1.2} />,
          <Polygon key={`${r}${c}${z}r`} points={right} fill={B.cubeRight} stroke={B.edge} strokeWidth={1.2} />,
        );
      }
    }
  }
  return (
    <Svg width={W} height={H}>
      {cubes}
    </Svg>
  );
}

/** Shows the target turning through all four turns next to the mirror: no turn ever matches it. */
function TurnDemo({ target, mirrorGrid }: { target: Grid; mirrorGrid: Grid }) {
  const { reduceMotion } = useLabs();
  const [spin] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduceMotion) return;
    const step = (to: number) =>
      Animated.sequence([
        Animated.timing(spin, { toValue: to, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.delay(500),
      ]);
    const loop = Animated.loop(Animated.sequence([step(1), step(2), step(3), step(4), Animated.timing(spin, { toValue: 0, duration: 0, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, spin]);

  const turns = [target, rotate90(target), rotate90(rotate90(target)), rotate90(rotate90(rotate90(target)))];

  return (
    <Card tone="accent">
      <HeadingText>{t('spatialNet.whyTitle')}</HeadingText>
      <View style={styles.demoRow}>
        {reduceMotion ? (
          <View style={styles.turnsRow}>
            {turns.map((g, i) => (
              <GridSvg key={i} grid={g} cell={14} />
            ))}
          </View>
        ) : (
          <Animated.View
            style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 4], outputRange: ['0deg', '360deg'] }) }] }}
          >
            <GridSvg grid={target} cell={22} />
          </Animated.View>
        )}
        <View style={styles.mirrorBox}>
          <GridSvg grid={mirrorGrid} cell={reduceMotion ? 14 : 22} fill={B.mirror} />
        </View>
      </View>
      <BodyText>{t('spatialNet.whyBody')}</BodyText>
    </Card>
  );
}

export default function SpatialNetScreen() {
  const { colors } = spatialNetTheme; // the screen sits outside its own GameThemeScope
  const levels = useLabLevels('spatialNet', SPATIAL_PUZZLES.length);
  const puzzle = SPATIAL_PUZZLES[levels.index];
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState<boolean | null>(null);

  const pick = (i: number) => {
    levels.setIndex(i);
    setPicked(null);
    setChecked(null);
  };

  const correct = puzzle.kind === 'stack' ? String(countCubes(puzzle.heights)) : puzzle.correctId;

  const onCheck = () => {
    if (!picked) return;
    const ok = picked === correct;
    setChecked(ok);
    if (ok) levels.win({ spatial: 3 }, 'logic_tower');
  };

  const choose = (id: string) => {
    setPicked(id);
    setChecked(null);
  };

  const pickedMirror =
    checked === false && puzzle.kind === 'rotate'
      ? puzzle.options.find((o) => o.id === picked && isMirrorOnly(puzzle.target, o.grid))
      : undefined;

  const options =
    puzzle.kind === 'stack'
      ? puzzle.choices.map((n) => ({ id: String(n), label: String(n), grid: null }))
      : puzzle.options.map((o) => ({ id: o.id, label: o.label, grid: o.grid }));

  return (
    <LabScreen labId="spatialNet" title={t('spatialNet.title')} badge={t('spatialNet.badge')}>
      <LevelPicker levels={levels} onPick={pick} />

      <Card>
        <HeadingText>{puzzle.prompt}</HeadingText>
        <BodyText muted>{t(`spatialNet.intro_${puzzle.kind}`)}</BodyText>
      </Card>

      {puzzle.kind !== 'net' ? (
        <Board label={puzzle.kind === 'stack' ? t('spatialNet.stackA11y') : t('spatialNet.targetA11y')}>
          <View style={styles.targetWrap}>
            <Text style={[styles.label, { color: colors.primaryText }]}>
              {puzzle.kind === 'stack' ? t('spatialNet.stackLabel') : t('spatialNet.targetLabel')}
            </Text>
            {puzzle.kind === 'stack' ? <IsoStack heights={puzzle.heights} /> : <GridSvg grid={puzzle.target} cell={28} />}
          </View>
        </Board>
      ) : null}

      <Card>
        <View style={styles.optGrid}>
          {options.map((opt) => {
            const active = picked === opt.id;
            return (
              <Tap
                key={opt.id}
                accessibilityRole="radio"
                accessibilityLabel={opt.label}
                accessibilityState={{ selected: active }}
                onPress={() => choose(opt.id)}
                style={[
                  styles.optCard,
                  {
                    backgroundColor: active ? colors.sunken : colors.surface,
                    borderColor: active ? colors.secondary : colors.border,
                    borderWidth: active ? 3 : 1,
                  },
                ]}
              >
                {opt.grid ? <GridSvg grid={opt.grid} cell={puzzle.kind === 'net' ? 18 : 22} /> : null}
                <Text style={[opt.grid ? styles.label : styles.bigNum, { color: colors.text }]}>{opt.label}</Text>
              </Tap>
            );
          })}
        </View>
        <ActionButton label={t('app.check')} disabled={!picked} onPress={onCheck} />
      </Card>

      {checked ? (
        <WinBanner message={t(`spatialNet.win_${puzzle.kind}`)} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : checked === false ? (
        <FeedbackBanner kind="danger" message={t(`spatialNet.fail_${puzzle.kind}`)} />
      ) : null}

      {pickedMirror && puzzle.kind === 'rotate' ? <TurnDemo target={puzzle.target} mirrorGrid={pickedMirror.grid} /> : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  targetWrap: { alignItems: 'center', gap: space[2], paddingVertical: space[3] },
  label: { fontSize: 13, fontWeight: '700' },
  bigNum: { fontSize: 24, fontWeight: '800' },
  optGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3], justifyContent: 'space-around' },
  optCard: {
    minWidth: 96,
    minHeight: touchMin + 16,
    padding: space[3],
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
  },
  demoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: space[3], gap: space[3] },
  turnsRow: { flexDirection: 'row', gap: space[2] },
  mirrorBox: { alignItems: 'center' },
});
