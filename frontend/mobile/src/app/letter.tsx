// S-21 The letter (FR-94): the letter from future you at its current readability, with one plain line on
// what that means. Its readable share follows the interest model's real certainty (journal.ts letterShare)
// and can go down; it is never rounded up. After four scored weeks it leads on to the paths (S-10), and it
// keeps the diary pages of the weeks played, so the student can look back.

import { router } from 'expo-router';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { LetterPaper } from '@/components/LetterPaper';
import { ReadabilityBar } from '@/components/ReadabilityBar';
import { ReadableText } from '@/components/ReadableText';
import { Screen } from '@/components/Screen';
import { letterShare, meaningOf, scoreInterests, topTypes } from '@/diary/journal';
import { useJournal } from '@/diary/useJournal';
import { ACTIVE_PLAN } from '@/game/progress';
import { resultsUnlocked } from '@/game/weekLoop';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

const HUDHUD = {
  light: require('../../assets/brand/hudhud-messenger.png'),
  dark: require('../../assets/brand/hudhud-messenger-dark.png'),
};

const goHome = () => (router.canGoBack() ? router.back() : router.replace('/home'));

export default function LetterScreen() {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const state = useJournal();

  const scores = state ? scoreInterests(state.journal.choices) : null;
  const share = scores ? letterShare(scores.meanSe) : 0;
  const top = scores ? topTypes(scores) : [];
  const weeks = state ? state.progress.completedWeeks : [];
  const card = { backgroundColor: colors.surface, borderColor: colors.border };

  return (
    <Screen>
      <Header title={t('letter.title')} onBack={goHome} help={t('letter.help')} />
      {state ? (
        <>
          <View style={styles.from}>
            <Image
              source={scheme === 'dark' ? HUDHUD.dark : HUDHUD.light}
              style={styles.mascot}
              resizeMode="contain"
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <AppText color="muted" style={styles.grow}>
              {t('letter.from')}
            </AppText>
          </View>

          <ReadabilityBar share={share} />
          <ReadableText id="letter-meaning" text={`${t(`letter.meaning.${meaningOf(share)}`)} ${t('letter.canBlur')}`} />

          <LetterPaper share={share} top={top} />
          <AppText variant="caption" color="muted">
            {t('letter.early')}
          </AppText>

          {resultsUnlocked(ACTIVE_PLAN, state.progress) ? (
            <View style={[styles.box, card]}>
              <AppText variant="title" accessibilityRole="header">
                {t('letter.readyTitle')}
              </AppText>
              <AppText color="muted">{t('letter.readyBody')}</AppText>
              <Button label={t('letter.seePaths')} onPress={() => router.push('/results')} />
            </View>
          ) : null}

          <View style={[styles.box, card]}>
            <AppText variant="title" accessibilityRole="header">
              {t('letter.diaryTitle')}
            </AppText>
            {weeks.length === 0 ? <AppText color="muted">{t('letter.diaryEmpty')}</AppText> : null}
            {weeks.map((n) => (
              <Button
                key={n}
                kind="text"
                label={n === 0 ? t('home.prologue') : t('home.diaryAction', { n })}
                onPress={() => router.push({ pathname: '/week/[n]/diary', params: { n: String(n) } })}
              />
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  from: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  mascot: { width: 72, height: 52 },
  grow: { flex: 1 },
  box: { borderWidth: 1, borderRadius: radius.xl, padding: space[4], gap: space[2] },
});
