// S-09 Sunday diary (F5, FR-14, FR-94): shown when a week's last step ends, and again from the letter.
// A recap of the week (the games played, how many choices, which way they leaned), one callback to an
// earlier choice, the letter sharpening (or blurring, said plainly), "Saved. Next: Week N+1" and a nudge
// to take a break. After the last week it leads to the letter (S-21), then the paths (S-10).
// The practice week's page is the hook: Hudhud brings the letter, and only its first line can be read.
// Everything here comes from the journal on this phone (diary/journal.ts), so it works offline.

import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { gameOf } from '@/components/GameBanner';
import { ReadabilityBar } from '@/components/ReadabilityBar';
import { ReadableText } from '@/components/ReadableText';
import { Screen } from '@/components/Screen';
import { percent, weekDiary, type WeekDiary } from '@/diary/journal';
import { useJournal } from '@/diary/useJournal';
import { joinList } from '@/i18n/joinList';
import { ACTIVE_PLAN } from '@/game/progress';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

const HUDHUD = {
  light: require('../../../../assets/brand/hudhud-messenger.png'),
  dark: require('../../../../assets/brand/hudhud-messenger-dark.png'),
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

const goHome = () => router.replace('/home');

function hudhudKey(d: WeekDiary): string {
  if (d.choices === 0) return 'diary.hudhud.quiet';
  if (d.trend === 'first') return d.after > 0 ? 'diary.hudhud.first' : 'diary.hudhud.quiet';
  return `diary.hudhud.${d.trend}`;
}

export default function DiaryScreen() {
  const { t } = useTranslation();
  const tx = t as unknown as Translate;
  const { colors, scheme } = useTheme();
  const { n } = useLocalSearchParams<{ n: string }>();
  const state = useJournal();

  const week = Number(n);
  const planWeek = ACTIVE_PLAN.weeks.find((w) => w.week === week);
  const done = !!state && !!planWeek && state.progress.completedWeeks.includes(week);
  const next = ACTIVE_PLAN.weeks.find((w) => w.week > week);
  const card = { backgroundColor: colors.surface, borderColor: colors.border };
  // A link to a week that is not in the plan has no name to show, only the blank page.
  const heading = !planWeek ? t('diary.title') : week === 0 ? t('home.prologue') : t('home.weekTitle', { n: week });
  const type = (code: string) => tx(`results.type.${code}`);

  const mascot = (
    <Image
      source={scheme === 'dark' ? HUDHUD.dark : HUDHUD.light}
      style={styles.mascot}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );

  const nextBlock = next ? (
    <View style={[styles.box, card]}>
      <AppText variant="title" accessibilityRole="header">
        {t('diary.saved', { n: next.week })}
      </AppText>
      <AppText color="muted">{t('diary.break')}</AppText>
    </View>
  ) : (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 2 }]}>
      <AppText variant="title" accessibilityRole="header">
        {t('diary.savedLast')}
      </AppText>
      <AppText color="muted">{t('diary.lastWeek')}</AppText>
      <Button label={t('diary.openLetter')} onPress={() => router.replace('/letter')} />
    </View>
  );

  let body: ReactNode = null;
  if (state && !done) {
    body = <EmptyState title={t('diary.blank')} body={t('diary.blankBody')} action={{ label: t('diary.backHome'), onPress: goHome }} />;
  } else if (state && planWeek && week === 0) {
    body = (
      <>
        <View style={styles.center}>{mascot}</View>
        <ReadableText id="diary-prologue" variant="bodyL" text={t('diary.prologue')} />
        <View style={[styles.box, card]}>
          <AppText variant="title" accessibilityRole="header">
            {t('diary.letterTitle')}
          </AppText>
          <ReadabilityBar share={0} />
          <Button kind="text" label={t('diary.readLetter')} onPress={() => router.push('/letter')} />
        </View>
        {nextBlock}
      </>
    );
  } else if (state && planWeek) {
    const d = weekDiary(state.journal, week);
    const games = [...new Set(planWeek.steps.map((s) => gameOf(s.module)))].map((g) => t(`home.games.${g}.name`));
    const recap = [
      t('diary.played', { games: joinList(games, t('results.and')) }),
      d.choices > 0 ? (d.leaning ? t('diary.leaning', { type: type(d.leaning) }) : t('diary.spread')) : '',
    ]
      .filter(Boolean)
      .join(' ');
    const callback = d.callback
      ? tx(`diary.callback.${d.callback.kind}`, { week: d.callback.week, picked: type(d.callback.picked), over: type(d.callback.over) })
      : null;

    body = (
      <>
        <View style={styles.row}>
          {mascot}
          <View style={[styles.bubble, { backgroundColor: colors.sunken }]}>
            <AppText>{tx(hudhudKey(d))}</AppText>
          </View>
        </View>

        <View style={[styles.box, card]}>
          <ReadableText id={`diary-recap-${week}`} variant="bodyL" text={recap} />
          <AppText variant="label" color="muted">
            {t('diary.choices', { count: d.choices })}
          </AppText>
        </View>

        {callback ? (
          <View style={[styles.box, card]}>
            <AppText variant="title" accessibilityRole="header">
              {t('diary.rememberTitle')}
            </AppText>
            <ReadableText id={`diary-callback-${week}`} text={callback} />
          </View>
        ) : null}

        <View style={[styles.box, card]}>
          <AppText variant="title" accessibilityRole="header">
            {t('diary.letterTitle')}
          </AppText>
          <ReadabilityBar share={d.after} before={d.before} label={t('diary.now', { pct: percent(d.after) })} />
          {d.trend !== 'first' ? (
            <AppText variant="caption" color="muted">
              {t('diary.was', { pct: percent(d.before) })}
            </AppText>
          ) : null}
          {next ? <Button kind="text" label={t('diary.readLetter')} onPress={() => router.push('/letter')} /> : null}
        </View>

        {nextBlock}
      </>
    );
  }

  return (
    <Screen footer={done ? <Button kind={next ? 'primary' : 'text'} label={t('diary.backHome')} onPress={goHome} /> : undefined}>
      <Header title={t('diary.title')} onBack={goHome} help={t('diary.help')} />
      <AppText variant="displayL" accessibilityRole="header">
        {heading}
      </AppText>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center' },
  mascot: { width: 120, height: 86 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  bubble: { flex: 1, borderRadius: radius.xl, padding: space[3] },
  box: { borderWidth: 1, borderRadius: radius.xl, padding: space[4], gap: space[2] },
});
