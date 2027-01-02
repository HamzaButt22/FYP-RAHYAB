// S-12 Explore: the stream library (FR-60, FR-65). Every path at one level, chosen with three chips: after
// class 8 (Matric groups), after Matric and after Intermediate (not for class 11-12, see showsFields). It opens
// on the choice the student's class makes next. Works offline: the data is bundled with the app (src/library/).

import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Columns } from '@/components/Columns';
import { GameBanner, gameOf } from '@/components/GameBanner';
import { PageTitle } from '@/components/PageTitle';
import { Screen } from '@/components/Screen';
import { activeGames } from '@/game/gamePlan';
import { ACTIVE_PLAN } from '@/game/progress';
import { joinList } from '@/i18n/joinList';
import { SKILL_LABS } from '@/labs/flag';
import { STREAMS } from '@/library/data';
import { levelForGrade, levelsFor, pathsAt, topTypes, type Level } from '@/library/library';
import { cachedProfile } from '@/profile/profileApi';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';


/** Keys built at run time (levels, interest types); library.test.ts checks every one exists. */
function useTx(): (key: string, options?: Record<string, unknown>) => string {
  const { t } = useTranslation();
  return t as unknown as (key: string, options?: Record<string, unknown>) => string;
}

// Route types made on Windows name this '/labs/index' (a backslash in the file key); the route is '/labs'.
const LABS = '/labs' as Href;

export default function ExploreScreen() {
  const tx = useTx();
  const { colors } = useTheme();
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [grade, setGrade] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [chosen, setChosen] = useState<Level | null>(null);
  const levels = loaded ? levelsFor(grade) : levelsFor(12); // the third chip waits until the class is known
  const level = chosen && levels.includes(chosen) ? chosen : levelForGrade(grade);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void getKv()
        .then((kv) => live && setGrade(cachedProfile(kv, studentId)?.grade ?? null))
        .catch(() => undefined)
        .finally(() => live && setLoaded(true));
      return () => {
        live = false;
      };
    }, [studentId]),
  );

  const and = tx('results.and');
  return (
    <Screen edges={['top']} wide>
      <PageTitle title={tx('library.title')} read={tx('library.help')} />
      <AppText color="muted">{tx('library.help')}</AppText>

      {/* The three pilot games (FR-14) always show; Skill Labs stays behind its flag (AUDIT-1-013). */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tx('library.games.a11y')}
        onPress={() => router.navigate('/home')}
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: pressed ? colors.sunken : colors.surface, borderColor: colors.primary },
        ]}
      >
        <AppText variant="title">{tx('library.games.title')}</AppText>
        <AppText color="muted">{tx('library.games.body')}</AppText>
        {activeGames(ACTIVE_PLAN).map((module) => {
          const game = gameOf(module);
          return (
            <View key={module} style={[styles.gameRow, { backgroundColor: colors.sunken }]}>
              <View style={[styles.thumb, { backgroundColor: colors.bg }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <GameBanner game={game} />
              </View>
              <View style={styles.gameText}>
                <AppText variant="heading">{tx(`home.games.${game}.name`)}</AppText>
                <AppText variant="caption" color="muted">
                  {tx(`home.games.${game}.about`)}
                </AppText>
              </View>
            </View>
          );
        })}
      </Pressable>

      {SKILL_LABS ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tx('library.labs.a11y')}
          onPress={() => router.push(LABS)}
          style={({ pressed }) => [
            styles.card,
            { backgroundColor: pressed ? colors.sunken : colors.surface, borderColor: colors.primary },
          ]}
        >
          <AppText variant="title">{tx('library.labs.title')}</AppText>
          <AppText color="muted">{tx('library.labs.body')}</AppText>
        </Pressable>
      ) : null}

      <View style={styles.chips} accessibilityRole="tablist">
        {levels.map((l) => {
          const on = l === level;
          return (
            <Pressable
              key={l}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setChosen(l)}
              style={[
                styles.chip,
                {
                  backgroundColor: on ? colors.secondary : colors.surface,
                  borderColor: on ? colors.secondary : colors.border,
                },
              ]}
            >
              <AppText variant="label" color={on ? 'onSecondary' : 'text'}>
                {tx(`library.levels.${l}`)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <AppText variant="caption" color="muted">
        {tx(`library.levelHints.${level}`)}
      </AppText>

      <Columns>
        {pathsAt(STREAMS, level).map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityHint={tx('library.help')}
            onPress={() => router.push({ pathname: '/stream/[id]', params: { id: p.id } })}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: pressed ? colors.sunken : colors.surface, borderColor: colors.border },
            ]}
          >
            <AppText variant="title">{p.name}</AppText>
            <AppText color="muted">
              {p.riasec
                ? tx('library.suits', { list: joinList(topTypes(p, 2).map((t) => tx(`results.type.${t}`)), and) })
                : tx('library.suitsMirror')}
            </AppText>
            {p.tests?.length ? (
              <AppText variant="caption" color="secondaryText">
                {tx('library.tests', { list: p.tests.join(', ') })}
              </AppText>
            ) : null}
            {p.verify ? (
              <AppText variant="caption" color="primaryText">
                {tx('library.checkBadge')}
              </AppText>
            ) : null}
          </Pressable>
        ))}
      </Columns>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  gameRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[2], borderRadius: radius.lg },
  thumb: { width: 88, height: 56, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  gameText: { flex: 1, gap: space[1] },
  chip: {
    minHeight: touchMin,
    paddingHorizontal: space[4],
    borderRadius: radius.pill,
    borderWidth: 1.5,
    justifyContent: 'center',
  },
  card: { flexGrow: 1, borderWidth: 1, borderRadius: radius.lg, padding: space[4], gap: space[1] },
});
