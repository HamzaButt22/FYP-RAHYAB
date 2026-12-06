// S-02 Welcome (FR-02): the promise card, and "I already have a profile" for a student moving to a new phone
// (S-29, FR-12). The other two onboarding cards come with the onboarding screens.

import { router } from 'expo-router';
import { Image, StyleSheet, View } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { ReadableText } from '@/components/ReadableText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { useAppState } from '@/state/AppState';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

const HUDHUD = {
  light: require('../../../assets/brand/hudhud-messenger.png'),
  dark: require('../../../assets/brand/hudhud-messenger-dark.png'),
};

export default function WelcomeScreen() {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const { profiles } = useAppState();
  return (
    <Screen
      footer={
        <>
          <Button label={t('onboarding.welcome.start')} onPress={() => router.push('/join')} />
          <Button kind="text" label={t('relink.start')} onPress={() => router.push('/relink')} />
          {/* Adding a student on a shared phone (FR-07): the way back to the others. */}
          {profiles.length > 0 ? (
            <Button kind="text" label={t('profiles.back')} onPress={() => router.replace('/profiles')} />
          ) : null}
        </>
      }
    >
      <Image
        source={scheme === 'dark' ? HUDHUD.dark : HUDHUD.light}
        style={styles.mascot}
        resizeMode="contain"
        accessibilityRole="image"
        accessibilityLabel={t('onboarding.welcome.mascotLabel')}
      />
      <AppText variant="displayL" accessibilityRole="header">
        {t('onboarding.welcome.title')}
      </AppText>
      <ReadableText id="welcome" variant="bodyL" color="muted" text={t('onboarding.welcome.body')} />
      <View style={[styles.promise, { backgroundColor: colors.sunken }]}>
        <Lock color={colors.text} size={24} strokeWidth={2} accessibilityElementsHidden importantForAccessibility="no" />
        <AppText style={styles.promiseText}>{t('onboarding.welcome.promise')}</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mascot: { width: 220, height: 160, alignSelf: 'center', marginVertical: space[5] },
  promise: { flexDirection: 'row', alignItems: 'center', gap: space[4], padding: space[4], borderRadius: radius.lg },
  promiseText: { flex: 1 },
});
