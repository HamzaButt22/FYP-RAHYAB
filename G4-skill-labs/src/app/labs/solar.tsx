import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen, MeterBar } from '@/components/LabUI';
import { SOLAR_LEVELS, evaluateSolarGrid } from '@/engine/tryADay';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

export default function SolarLabScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const [levelIdx, setLevelIdx] = useState(0);
  const level = SOLAR_LEVELS[levelIdx];
  const [switches, setSwitches] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState<ReturnType<typeof evaluateSolarGrid> | null>(null);

  const toggle = (id: string) => {
    setSwitches((prev) => ({ ...prev, [id]: !prev[id] }));
    setChecked(null);
  };

  const live = evaluateSolarGrid(level, switches);

  const onVerify = () => {
    const res = evaluateSolarGrid(level, switches);
    setChecked(res);
    if (res.status === 'stable') {
      completeLab('solar', { concepts: 12, spatial: 6 }, 'solar_grid');
    }
  };

  const nextLevel = () => {
    const next = (levelIdx + 1) % SOLAR_LEVELS.length;
    setLevelIdx(next);
    setSwitches({});
    setChecked(null);
  };

  return (
    <LabScreen title={t('solar.title')} badge={t('solar.badge')}>
      <Card>
        <HeadingText>{level.title}</HeadingText>
        <BodyText muted>{t('solar.intro')}</BodyText>
      </Card>

      <Card>
        <MeterBar
          label={`${t('solar.currentLabel')} (${live.watts}W @ ${level.voltage}V)`}
          value={live.totalAmps}
          max={level.maxAmps + 4}
          tone={live.totalAmps > level.maxAmps ? 'primary' : 'secondary'}
          suffix=" A"
        />
        <BodyText muted>
          {t('solar.targetLabel')}: ≥ {level.minTargetAmps} A | {t('solar.safeLimit')}: {level.maxAmps} A
        </BodyText>

        <View style={styles.list}>
          {level.branches.map((b) => {
            const on = Boolean(switches[b.id]);
            return (
              <Pressable
                key={b.id}
                accessibilityRole="switch"
                accessibilityLabel={b.label}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(b.id)}
                style={[
                  styles.branchRow,
                  {
                    backgroundColor: on ? colors.secondary : colors.sunken,
                    borderColor: on ? colors.secondary : colors.border,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.branchTitle, { color: on ? colors.onSecondary : colors.text }]}>
                    {b.label}
                  </Text>
                  <Text style={[styles.branchSub, { color: on ? colors.onSecondary : colors.muted }]}>
                    Pulls {b.amps} A ({b.amps * level.voltage} W)
                  </Text>
                </View>
                <Text style={[styles.stateTag, { color: on ? colors.onSecondary : colors.text }]}>
                  {on ? 'ON' : 'OFF'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ActionButton label={t('solar.verify')} onPress={onVerify} />
      </Card>

      {checked ? (
        <FeedbackBanner
          kind={checked.status === 'stable' ? 'success' : 'danger'}
          message={
            checked.status === 'stable'
              ? t('solar.win')
              : checked.status === 'overload'
                ? t('solar.overload')
                : t('solar.under')
          }
          onContinue={checked.status === 'stable' ? () => router.back() : undefined}
        />
      ) : null}

      {checked?.status === 'stable' ? (
        <ActionButton label={t('app.nextStep')} kind="outline" onPress={nextLevel} />
      ) : null}
    </LabScreen>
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
