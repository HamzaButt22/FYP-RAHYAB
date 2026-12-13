// S-07 Home (FR-13, FR-52): this week's game (PlayCard: banner, name, place in the week, time left, one
// Start/Continue button), the week's games with their banners and states (WeekList), the letter preview (how
// readable it is, S-21) with the last diary page (S-09), and the paths, locked with a progress bar until four
// scored weeks are done. Until the family's consent slip is
// claimed, a banner says that nothing is saved yet and links to S-04 (FR-05).

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Columns } from '@/components/Columns';
import { EmptyState } from '@/components/EmptyState';
import { PlayCard } from '@/components/PlayCard';
import { WeekList } from '@/components/WeekList';
import { Screen } from '@/components/Screen';
import { ReadabilityBar } from '@/components/ReadabilityBar';
import { letterShare, scoreInterests, type Journal } from '@/diary/journal';
import { loadJournal } from '@/diary/store';
import { ACTIVE_PLAN, loadProgress } from '@/game/progress';
import { waitingActionKey } from '@/join/waitingBanner';
import { needsGroup, type Profile } from '@/profile/profile';
import { cachedProfile, loadProfile } from '@/profile/profileApi';
import {
  WEEKS_FOR_RESULTS,
  currentStep,
  minutesLeftThisWeek,
  resultsUnlocked,
  scoredWeeksDone,
  weekRows,
  type Progress,
} from '@/game/weekLoop';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

export default function HomeScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { session, profiles } = useAppState();
  const waiting = session?.consentState !== 'granted';
  const alone = profiles.find((p) => p.studentId === session?.studentId)?.alone;
  const studentId = session?.studentId ?? '';
  const [progress, setProgress] = useState<Progress | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [journal, setJournal] = useState<Journal | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void getKv()
        .then(async (kv) => {
          if (!live) return;
          setProgress(loadProgress(kv, studentId));
          setJournal(loadJournal(kv, studentId));
          setProfile(cachedProfile(kv, studentId)); // offline: the last profile the server sent
          const r = await loadProfile(kv, studentId); // online: refresh it (best effort)
          if (live && r.kind === 'ready') setProfile(r.profile);
        })
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [studentId])
  );

  const here = progress ? currentStep(ACTIVE_PLAN, progress) : null;
  const card = { backgroundColor: colors.surface, borderColor: colors.border };
  const done = progress ? scoredWeeksDone(ACTIVE_PLAN, progress) : 0;
  const share = journal ? letterShare(scoreInterests(journal.choices).meanSe) : 0;
  const lastWeek = progress?.completedWeeks[progress.completedWeeks.length - 1];
  const thisWeek = progress ? weekRows(ACTIVE_PLAN, progress) : null;

  return (
    <Screen edges={['top']} wide>
      <AppText variant="displayL" accessibilityRole="header">
        {profile?.nickname ? t('home.greeting', { name: profile.nickname }) : t('home.title')}
      </AppText>

      {waiting ? (
        <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 2 }]}>
          <AppText variant="title" accessibilityRole="header">
            {t('home.consentPendingTitle')}
          </AppText>
          <AppText color="muted">{t('home.consentPendingBody')}</AppText>
          <Button kind="text" label={t(waitingActionKey(alone))} onPress={() => router.push('/consent')} />
        </View>
      ) : null}

      {profile?.check_in_due ? (
        <View style={[styles.box, card]}>
          <AppText variant="title" accessibilityRole="header">
            {t('home.checkInTitle')}
          </AppText>
          <AppText color="muted">{t('home.checkInBody')}</AppText>
          <Button kind="text" label={t('home.checkInAction')} onPress={() => router.push('/profile')} />
        </View>
      ) : needsGroup(profile) ? (
        <View style={[styles.box, card]}>
          <AppText variant="title" accessibilityRole="header">
            {t('profile.promptTitle')}
          </AppText>
          <AppText color="muted">{t('profile.promptBody')}</AppText>
          <Button kind="text" label={t('profile.promptAction')} onPress={() => router.push('/profile')} />
        </View>
      ) : null}

      <Columns max={2}>
        <>
          {progress && here ? (
            <PlayCard
              module={here.step.module}
              weekLabel={here.week.week === 0 ? t('home.prologue') : t('home.weekTitle', { n: here.week.week })}
              step={progress.stepIndex + 1}
              steps={here.week.steps.length}
              minutesLeft={minutesLeftThisWeek(ACTIVE_PLAN, progress)}
              started={progress.stepIndex > 0}
              onPress={() => router.push('/play')}
            />
          ) : null}
          {progress && !here ? <EmptyState title={t('home.allDone')} body={t('home.allDoneBody')} /> : null}
          {thisWeek ? (
            <WeekList
              title={
                here
                  ? thisWeek.week.week === 0
                    ? t('home.prologue')
                    : t('home.weekTitle', { n: thisWeek.week.week })
                  : t('home.yourGames')
              }
              rows={thisWeek.rows.map((r) => ({ id: r.step.id, module: r.step.module, state: r.state }))}
            />
          ) : null}
        </>
        <>
          {progress ? (
            <View style={[styles.box, card]}>
              <AppText variant="title" accessibilityRole="header">
                {t('home.letterTitle')}
              </AppText>
              <AppText color="muted">{t('home.letterBody')}</AppText>
              <ReadabilityBar share={share} />
              <Button kind="text" label={t('home.letterAction')} onPress={() => router.push('/letter')} />
              {lastWeek !== undefined && lastWeek > 0 ? (
                <Button
                  kind="text"
                  label={t('home.diaryAction', { n: lastWeek })}
                  onPress={() => router.push({ pathname: '/week/[n]/diary', params: { n: String(lastWeek) } })}
                />
              ) : null}
            </View>
          ) : null}

          {progress ? (
            <View style={[styles.box, card]}>
              <AppText variant="title" accessibilityRole="header">
                {t('results.title')}
              </AppText>
              {resultsUnlocked(ACTIVE_PLAN, progress) ? (
                <Button label={t('home.seePaths')} onPress={() => router.push('/results')} />
              ) : (
                <>
                  <AppText color="muted">{t('home.pathsLocked', { weeks: WEEKS_FOR_RESULTS })}</AppText>
                  <View
                    style={styles.bar}
                    accessibilityRole="progressbar"
                    accessibilityLabel={t('home.weeksDone', { n: done, total: WEEKS_FOR_RESULTS })}
                    accessibilityValue={{ min: 0, max: WEEKS_FOR_RESULTS, now: done }}
                  >
                    {Array.from({ length: WEEKS_FOR_RESULTS }, (_, i) => (
                      <View key={i} style={[styles.segment, { backgroundColor: i < done ? colors.secondary : colors.sunken }]} />
                    ))}
                  </View>
                  <AppText variant="label" color="muted">
                    {t('home.weeksDone', { n: done, total: WEEKS_FOR_RESULTS })}
                  </AppText>
                </>
              )}
            </View>
          ) : null}

        </>
      </Columns>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.xl, padding: space[4], gap: space[2] },
  bar: { flexDirection: 'row', gap: space[1], marginTop: space[1] },
  segment: { flex: 1, height: space[2], borderRadius: radius.pill },
});
