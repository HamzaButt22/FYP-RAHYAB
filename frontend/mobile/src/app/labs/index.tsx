// S-25 Skill Labs hub (FR-113): practicals and practice tasks after the four weeks, as a plain list. Any lab,
// any order. Progress stays on the phone. Labs for the student's own paths come first (topic map, FR-114).
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import { AppText } from '@/components/AppText';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { BOOLEAN_VAULT_LEVELS, DISPATCH_ROUNDS, SPATIAL_PUZZLES } from '@/labs/engine/cognitive';
import { ALGEBRA_LEVELS, CHEM_REACTIONS } from '@/labs/engine/concepts';
import { FAMILY_TALK_SCENARIOS, MINDSET_CHALLENGES } from '@/labs/engine/lifeSkills';
import type { LabId } from '@/labs/engine/progression';
import { BUG_HUNTER_LEVELS, TRIAGE_CASES } from '@/labs/engine/tryADay';
import { useLabs } from '@/labs/state/LabStore';
import { t } from '@/labs/t';
import { loadCourseInputs } from '@/library/courses';
import { TOPIC_MAP } from '@/library/data';
import { labsForPaths } from '@/library/topics';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { SHEETS } from '@/workbench/sim/sheets';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

type Group = 'practicals' | 'thinking' | 'talk';

interface LabEntry {
  id: LabId;
  route: string;
  /** Key of the lab's name and its subject line under labs.<key>. */
  key: string;
  subjectKey: string;
  group: Group;
  count: number;
}

const LABS: LabEntry[] = [
  { id: 'circuits', route: '/labs/circuits', key: 'circuits.title', subjectKey: 'circuits.subject', group: 'practicals', count: SHEETS.length },
  { id: 'chemBalance', route: '/labs/chem-balance', key: 'chemBalance.title', subjectKey: 'chemBalance.badge', group: 'practicals', count: CHEM_REACTIONS.length },
  { id: 'triage', route: '/labs/triage', key: 'triage.title', subjectKey: 'triage.badge', group: 'practicals', count: TRIAGE_CASES.length },
  { id: 'bugHunter', route: '/labs/bug-hunter', key: 'bugHunter.title', subjectKey: 'bugHunter.badge', group: 'practicals', count: BUG_HUNTER_LEVELS.length },
  { id: 'algebraScale', route: '/labs/algebra-scale', key: 'algebraScale.title', subjectKey: 'algebraScale.badge', group: 'practicals', count: ALGEBRA_LEVELS.length },
  { id: 'logicGrid', route: '/labs/logic-grid', key: 'logicGrid.title', subjectKey: 'logicGrid.badge', group: 'thinking', count: BOOLEAN_VAULT_LEVELS.length },
  { id: 'spatialNet', route: '/labs/spatial-net', key: 'spatialNet.title', subjectKey: 'spatialNet.badge', group: 'thinking', count: SPATIAL_PUZZLES.length },
  { id: 'dispatchMemory', route: '/labs/dispatch-memory', key: 'dispatchMemory.title', subjectKey: 'dispatchMemory.badge', group: 'thinking', count: DISPATCH_ROUNDS.length },
  { id: 'familyTalk', route: '/labs/family-talk', key: 'familyTalk.title', subjectKey: 'familyTalk.badge', group: 'talk', count: FAMILY_TALK_SCENARIOS.length },
  { id: 'mindsetLab', route: '/labs/mindset-lab', key: 'mindsetLab.title', subjectKey: 'mindsetLab.badge', group: 'talk', count: MINDSET_CHALLENGES.length },
];

const GROUPS: Group[] = ['practicals', 'thinking', 'talk'];

export default function LabsHub() {
  const { colors } = useTheme();
  const { growth } = useLabs();
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [recommended, setRecommended] = useState<string[]>([]);
  useEffect(() => {
    if (!studentId) return;
    void getKv().then((kv) => {
      const paths = loadCourseInputs(kv, studentId)?.paths?.slice(0, 3) ?? [];
      setRecommended(labsForPaths(TOPIC_MAP, paths));
    });
  }, [studentId]);

  return (
    <Screen>
      <Header title={t('app.title')} onBack={() => router.replace('/explore' as Href)} />
      <AppText color="muted">{t('hub.intro')}</AppText>
      {GROUPS.map((group) => {
        const items = LABS.filter((l) => l.group === group).sort(
          (a, b) => Number(recommended.includes(b.id)) - Number(recommended.includes(a.id)),
        );
        return (
          <View key={group} style={styles.group}>
            <AppText variant="title" accessibilityRole="header">
              {t(`hub.groups.${group}.title`)}
            </AppText>
            <AppText color="muted">{t(`hub.groups.${group}.desc`)}</AppText>
            <View style={[styles.list, { borderColor: colors.border }]}>
              {items.map((lab, i) => {
                const done = growth.completedLevels[lab.id]?.length ?? 0;
                const fits = recommended.includes(lab.id);
                const status = t('hub.progress', { done, total: lab.count });
                return (
                  <Pressable
                    key={lab.id}
                    accessibilityRole="button"
                    accessibilityLabel={[t(lab.key), t(lab.subjectKey), status, fits ? t('hub.forYou') : ''].filter(Boolean).join(', ')}
                    onPress={() => router.push(lab.route as Href)}
                    style={({ pressed }) => [
                      styles.row,
                      {
                        borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
                        borderTopColor: colors.border,
                        backgroundColor: pressed ? colors.sunken : colors.surface,
                      },
                    ]}
                  >
                    <View style={styles.flex}>
                      <AppText variant="label">{t(lab.key)}</AppText>
                      <AppText variant="caption" color="muted">
                        {t(lab.subjectKey)}
                      </AppText>
                      <AppText variant="caption" color={done >= lab.count ? 'success' : 'muted'}>
                        {status}
                        {fits ? ` · ${t('hub.forYou')}` : ''}
                      </AppText>
                    </View>
                    <ChevronRight size={20} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no" />
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  group: { gap: space[2], marginTop: space[4] },
  list: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: touchMin + 16,
    paddingHorizontal: space[3],
    paddingVertical: space[3],
  },
});
