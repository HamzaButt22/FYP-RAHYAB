import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen } from '@/components/LabUI';
import { type Grid, SPATIAL_PUZZLES } from '@/engine/cognitive';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

function ShapeGrid({ grid, fillColor }: { grid: Grid; fillColor: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.gridBox}>
      {grid.map((row, r) => (
        <View key={r} style={styles.gridRow}>
          {row.map((cell, c) => (
            <View
              key={c}
              style={[
                styles.cell,
                {
                  backgroundColor: cell === 1 ? fillColor : colors.sunken,
                  borderColor: colors.border,
                },
              ]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export default function SpatialNetScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const [idx, setIdx] = useState(0);
  const puzzle = SPATIAL_PUZZLES[idx];
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState<boolean | null>(null);

  const onCheck = () => {
    if (!picked) return;
    const ok = picked === puzzle.correctId;
    setChecked(ok);
    if (ok) {
      completeLab('spatialNet', { spatial: 14 }, 'logic_tower');
    }
  };

  const nextPuzzle = () => {
    setIdx((idx + 1) % SPATIAL_PUZZLES.length);
    setPicked(null);
    setChecked(null);
  };

  return (
    <LabScreen title={t('spatialNet.title')} badge={t('spatialNet.badge')}>
      <Card>
        <HeadingText>{puzzle.prompt}</HeadingText>
        <BodyText muted>{t('spatialNet.intro')}</BodyText>
        <View style={styles.targetWrap}>
          <Text style={[styles.label, { color: colors.primaryText }]}>Target Shape</Text>
          <ShapeGrid grid={puzzle.target} fillColor={colors.primary} />
        </View>
      </Card>

      <Card>
        <View style={styles.optGrid}>
          {puzzle.options.map((opt) => {
            const active = picked === opt.id;
            return (
              <Pressable
                key={opt.id}
                accessibilityRole="radio"
                accessibilityLabel={opt.label}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setPicked(opt.id);
                  setChecked(null);
                }}
                style={[
                  styles.optCard,
                  {
                    backgroundColor: active ? colors.sunken : colors.surface,
                    borderColor: active ? colors.secondary : colors.border,
                    borderWidth: active ? 2 : 1,
                  },
                ]}
              >
                <ShapeGrid grid={opt.grid} fillColor={colors.secondary} />
                <Text style={[styles.label, { color: colors.text }]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <ActionButton label={t('app.check')} disabled={!picked} onPress={onCheck} />
      </Card>

      {checked !== null ? (
        <FeedbackBanner
          kind={checked ? 'success' : 'danger'}
          message={checked ? t('spatialNet.win') : t('spatialNet.fail')}
          onContinue={checked ? () => router.back() : undefined}
        />
      ) : null}

      {checked ? <ActionButton label={t('app.nextStep')} kind="outline" onPress={nextPuzzle} /> : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  targetWrap: { alignItems: 'center', gap: space[2], paddingVertical: space[2] },
  label: { fontSize: 13, fontWeight: '700' },
  gridBox: { gap: 3 },
  gridRow: { flexDirection: 'row', gap: 3 },
  cell: { width: 24, height: 24, borderRadius: 4, borderWidth: 1 },
  optGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3], justifyContent: 'space-around' },
  optCard: {
    minWidth: 110,
    minHeight: touchMin,
    padding: space[3],
    borderRadius: radius.md,
    alignItems: 'center',
    gap: space[2],
  },
});
