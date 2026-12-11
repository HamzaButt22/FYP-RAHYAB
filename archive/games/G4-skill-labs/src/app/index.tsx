import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import {
  Brain,
  CheckCircle2,
  Cpu,
  FlaskConical,
  HeartHandshake,
  Lightbulb,
  Scale,
  ShieldCheck,
  Sparkles,
  Smartphone,
  Stethoscope,
  SunMedium,
  TrainFront,
  Zap,
} from 'lucide-react-native';

import {
  ActionButton,
  BodyText,
  Card,
  HeadingText,
  LabScreen,
  MeterBar,
  Tap,
} from '@/components/LabUI';
import { BOOLEAN_VAULT_LEVELS, DISPATCH_ROUNDS, SPATIAL_PUZZLES } from '@/engine/cognitive';
import { ALGEBRA_LEVELS, CHEM_REACTIONS } from '@/engine/concepts';
import { FAMILY_TALK_SCENARIOS, MINDSET_CHALLENGES } from '@/engine/lifeSkills';
import { BUG_HUNTER_LEVELS, SOLAR_LEVELS, TRIAGE_CASES } from '@/engine/tryADay';
import {
  BLUEPRINT_PRESETS,
  COOP_GOAL,
  TOWN_UPGRADE_LABELS,
  type LabId,
  type RadarKey,
  type TownUpgradeId,
  badgeTier,
  radarBand,
  recommendedLabIds,
} from '@/engine/progression';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { GAME_THEMES } from '@/theme/games';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

interface LabEntry {
  id: LabId;
  route: string;
  titleKey: string;
  badgeKey: string;
  pillar: 'tryADay' | 'cognitive' | 'concepts' | 'lifeSkills';
  icon: 'solar' | 'bug' | 'triage' | 'logic' | 'spatial' | 'memory' | 'algebra' | 'chem' | 'family' | 'mindset';
}

const LAB_CATALOG: LabEntry[] = [
  { id: 'solar', route: '/labs/solar', titleKey: 'solar.title', badgeKey: 'solar.badge', pillar: 'tryADay', icon: 'solar' },
  { id: 'bugHunter', route: '/labs/bug-hunter', titleKey: 'bugHunter.title', badgeKey: 'bugHunter.badge', pillar: 'tryADay', icon: 'bug' },
  { id: 'triage', route: '/labs/triage', titleKey: 'triage.title', badgeKey: 'triage.badge', pillar: 'tryADay', icon: 'triage' },
  { id: 'logicGrid', route: '/labs/logic-grid', titleKey: 'logicGrid.title', badgeKey: 'logicGrid.badge', pillar: 'cognitive', icon: 'logic' },
  { id: 'spatialNet', route: '/labs/spatial-net', titleKey: 'spatialNet.title', badgeKey: 'spatialNet.badge', pillar: 'cognitive', icon: 'spatial' },
  { id: 'dispatchMemory', route: '/labs/dispatch-memory', titleKey: 'dispatchMemory.title', badgeKey: 'dispatchMemory.badge', pillar: 'cognitive', icon: 'memory' },
  { id: 'algebraScale', route: '/labs/algebra-scale', titleKey: 'algebraScale.title', badgeKey: 'algebraScale.badge', pillar: 'concepts', icon: 'algebra' },
  { id: 'chemBalance', route: '/labs/chem-balance', titleKey: 'chemBalance.title', badgeKey: 'chemBalance.badge', pillar: 'concepts', icon: 'chem' },
  { id: 'familyTalk', route: '/labs/family-talk', titleKey: 'familyTalk.title', badgeKey: 'familyTalk.badge', pillar: 'lifeSkills', icon: 'family' },
  { id: 'mindsetLab', route: '/labs/mindset-lab', titleKey: 'mindsetLab.title', badgeKey: 'mindsetLab.badge', pillar: 'lifeSkills', icon: 'mindset' },
];

const LEVEL_COUNTS: Record<LabId, number> = {
  solar: SOLAR_LEVELS.length,
  bugHunter: BUG_HUNTER_LEVELS.length,
  triage: TRIAGE_CASES.length,
  logicGrid: BOOLEAN_VAULT_LEVELS.length,
  spatialNet: SPATIAL_PUZZLES.length,
  dispatchMemory: DISPATCH_ROUNDS.length,
  algebraScale: ALGEBRA_LEVELS.length,
  chemBalance: CHEM_REACTIONS.length,
  familyTalk: FAMILY_TALK_SCENARIOS.length,
  mindsetLab: MINDSET_CHALLENGES.length,
};

const RADAR_ROWS: { key: RadarKey; label: string; tone: 'primary' | 'secondary' | 'success' | 'accent' }[] = [
  { key: 'logic', label: 'hub.radar.logic', tone: 'primary' },
  { key: 'spatial', label: 'hub.radar.spatial', tone: 'secondary' },
  { key: 'memory', label: 'hub.radar.memory', tone: 'secondary' },
  { key: 'concepts', label: 'hub.radar.concepts', tone: 'success' },
  { key: 'readiness', label: 'hub.radar.readiness', tone: 'accent' },
];

function LabIcon({ icon, color }: { icon: LabEntry['icon']; color: string }) {
  switch (icon) {
    case 'solar': return <Zap size={20} color={color} />;
    case 'bug': return <Cpu size={20} color={color} />;
    case 'triage': return <Stethoscope size={20} color={color} />;
    case 'logic': return <ShieldCheck size={20} color={color} />;
    case 'spatial': return <Brain size={20} color={color} />;
    case 'memory': return <TrainFront size={20} color={color} />;
    case 'algebra': return <Scale size={20} color={color} />;
    case 'chem': return <FlaskConical size={20} color={color} />;
    case 'family': return <HeartHandshake size={20} color={color} />;
    case 'mindset': return <Lightbulb size={20} color={color} />;
  }
}

export default function SkillHubScreen() {
  const { colors, scheme, setScheme } = useTheme();
  const { ready, preset, growth, hapticsOn, setHaptics, selectPreset, resetDemo } = useDemo();
  const recommended = recommendedLabIds(preset);

  const cycleTheme = () => {
    const next = scheme === 'light' ? 'dark' : scheme === 'dark' ? 'contrast' : 'light';
    setScheme(next);
  };

  const pillars: ('tryADay' | 'cognitive' | 'concepts' | 'lifeSkills')[] = [
    'tryADay',
    'cognitive',
    'concepts',
    'lifeSkills',
  ];

  return (
    <LabScreen
      title={t('app.title')}
      badge={t('app.subtitle')}
      showBack={false}
      headerRight={
        <View style={styles.chipRow}>
          <Tap
            accessibilityRole="switch"
            accessibilityLabel={t('app.haptics')}
            accessibilityState={{ checked: hapticsOn }}
            onPress={() => setHaptics(!hapticsOn)}
            style={[styles.themeChip, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Smartphone size={16} color={colors.text} />
            <Text style={[styles.chipText, { color: colors.text }]}>
              {hapticsOn ? t('app.hapticsOn') : t('app.hapticsOff')}
            </Text>
          </Tap>
          <Tap
            accessibilityRole="button"
            accessibilityLabel={t('app.themeToggle')}
            onPress={cycleTheme}
            style={[styles.themeChip, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <SunMedium size={16} color={colors.text} />
            <Text style={[styles.chipText, { color: colors.text }]}>{scheme.toUpperCase()}</Text>
          </Tap>
        </View>
      }
    >
      {!ready ? <BodyText muted>{t('app.loading')}</BodyText> : null}
      <Card tone="accent">
        <BodyText>{t('app.supervisorNote')}</BodyText>
      </Card>

      <Card>
        <HeadingText>{t('hub.profileHeading')}</HeadingText>
        <BodyText muted>{t('hub.profileSub')}</BodyText>
        <View style={styles.presetRow}>
          {BLUEPRINT_PRESETS.map((p) => {
            const active = p.id === preset.id;
            return (
              <Tap
                key={p.id}
                accessibilityRole="tab"
                accessibilityLabel={p.studentName}
                accessibilityState={{ selected: active }}
                onPress={() => selectPreset(p.id)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? colors.secondary : colors.sunken,
                    borderColor: active ? colors.secondary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.onSecondary : colors.text }]}>
                  {p.studentName}
                </Text>
              </Tap>
            );
          })}
        </View>
        <View style={[styles.blueprintBox, { backgroundColor: colors.sunken, borderColor: colors.border }]}>
          <Text style={[styles.boldText, { color: colors.primaryText }]}>
            {preset.gradeLabel} • Holland {preset.hollandCode}
          </Text>
          <BodyText>
            Top Path: {preset.topStream} | Plan B: {preset.planB}
          </BodyText>
          <BodyText muted>{preset.focusNote}</BodyText>
        </View>
      </Card>

      <Card>
        <View style={styles.radarHeader}>
          <HeadingText>{t('hub.radarHeading')}</HeadingText>
          <ActionButton label={t('app.reset')} kind="outline" onPress={resetDemo} />
        </View>
        <BodyText muted>{t('hub.radarSub')}</BodyText>
        {RADAR_ROWS.map((row) => (
          <MeterBar
            key={row.key}
            label={t(row.label)}
            value={growth.radar[row.key]}
            tone={row.tone}
            valueText={t(`bands.${radarBand(growth.radar[row.key])}`)}
          />
        ))}

        <View style={styles.townBox}>
          <Text style={[styles.boldText, { color: colors.text }]}>{t('hub.townProgress')}:</Text>
          <View style={styles.tagWrap}>
            {(Object.keys(TOWN_UPGRADE_LABELS) as TownUpgradeId[]).map((uId) => {
              const unlocked = growth.townUpgrades.includes(uId);
              return (
                <View
                  key={uId}
                  style={[
                    styles.upgradePill,
                    {
                      backgroundColor: unlocked ? colors.success : colors.sunken,
                      borderColor: unlocked ? colors.success : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.smallText, { color: unlocked ? colors.onPrimary : colors.muted }]}>
                    {unlocked ? '✓ ' : ''}
                    {TOWN_UPGRADE_LABELS[uId]}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        <View style={[styles.coopBox, { backgroundColor: colors.sunken }]}>
          <Text style={[styles.boldText, { color: colors.secondaryText }]}>{t('hub.coopHeading')}</Text>
          <BodyText muted>{t('hub.coopBody')}</BodyText>
          <MeterBar
            label={t('hub.coopMeter')}
            value={growth.coopCount}
            max={COOP_GOAL}
            tone="success"
            suffix={` / ${COOP_GOAL}`}
          />
        </View>
      </Card>

      <HeadingText>{t('hub.labsHeading')}</HeadingText>
      {pillars.map((pillarKey) => {
        const items = LAB_CATALOG.filter((l) => l.pillar === pillarKey);
        return (
          <View key={pillarKey} style={styles.pillarSection}>
            <Text style={[styles.pillarTag, { color: colors.primaryText }]}>
              {t(`hub.pillars.${pillarKey}.tag`)}
            </Text>
            <Text style={[styles.pillarTitle, { color: colors.text }]}>
              {t(`hub.pillars.${pillarKey}.title`)}
            </Text>
            <BodyText muted>{t(`hub.pillars.${pillarKey}.desc`)}</BodyText>

            {items.map((item) => {
              const isRec = recommended.includes(item.id);
              const isDone = growth.completedLabs.includes(item.id);
              const doneCount = growth.completedLevels[item.id]?.length ?? 0;
              const tier = badgeTier(doneCount, LEVEL_COUNTS[item.id]);
              const game = GAME_THEMES[item.id].colors;
              return (
                <Tap
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={t(item.titleKey)}
                  onPress={() => router.push(item.route as never)}
                  style={({ pressed }) => [
                    styles.labCard,
                    {
                      backgroundColor: pressed ? colors.sunken : colors.surface,
                      borderColor: isRec ? colors.primary : colors.border,
                      borderWidth: isRec ? 2 : 1,
                    },
                  ]}
                >
                  <View style={[styles.iconCircle, { backgroundColor: game.bg, borderColor: game.primary }]}>
                    <LabIcon icon={item.icon} color={game.primary} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.labTopRow}>
                      <Text style={[styles.labTitle, { color: colors.text }]}>{t(item.titleKey)}</Text>
                      {isDone ? <CheckCircle2 size={18} color={colors.success} /> : null}
                    </View>
                    <Text style={[styles.smallText, { color: colors.muted }]}>{t(item.badgeKey)}</Text>
                    <Text style={[styles.smallText, { color: colors.text }]}>
                      {t('levels.progress', { done: doneCount, total: LEVEL_COUNTS[item.id] })}
                      {tier !== 'none' ? ` • ${t(`levels.badges.${tier}`)}` : ''}
                    </Text>
                    {isRec ? (
                      <View style={styles.recRow}>
                        <Sparkles size={13} color={colors.primaryText} />
                        <Text style={[styles.smallText, { color: colors.primaryText }]}>
                          {t('hub.matched', { name: preset.studentName })}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </Tap>
              );
            })}
          </View>
        );
      })}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    minHeight: touchMin,
    paddingHorizontal: space[3],
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  chipText: { fontSize: 13, fontWeight: '700' },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  presetChip: {
    minHeight: touchMin,
    paddingHorizontal: space[3],
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  blueprintBox: { padding: space[3], borderRadius: radius.md, borderWidth: 1, gap: 4 },
  radarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  boldText: { fontSize: 14, fontWeight: '700' },
  smallText: { fontSize: 12, fontWeight: '600' },
  townBox: { gap: space[2], marginTop: space[2] },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  upgradePill: { paddingHorizontal: space[3], paddingVertical: space[1], borderRadius: radius.pill, borderWidth: 1 },
  coopBox: { padding: space[3], borderRadius: radius.md, gap: space[2], marginTop: space[2] },
  pillarSection: { gap: space[2], marginTop: space[2] },
  pillarTag: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  pillarTitle: { fontSize: 20, fontWeight: '800' },
  labCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[3],
    borderRadius: radius.lg,
    minHeight: 72,
  },
  iconCircle: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  chipRow: { flexDirection: 'row', gap: space[2] },
  labTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
  labTitle: { fontSize: 16, fontWeight: '700' },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
});
