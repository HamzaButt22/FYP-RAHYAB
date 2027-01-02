// The calm page shown when a screen or the whole app fails, instead of a blank or closed app. It must never fail
// itself, so it uses no provider of ours: plain text, the system font and the token colours.
//
// - ScreenBoundary wraps every screen of the navigator (app/_layout.tsx): one broken screen leaves the rest alone.
// - RootError is the app's last net (the `ErrorBoundary` export of app/_layout.tsx), also for a failed start.

import * as SplashScreen from 'expo-splash-screen';
import { router } from 'expo-router';
import { Component, useEffect, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { getColors, radius, space, touchMin } from '@/theme/tokens';

const HUDHUD = {
  light: require('../../assets/brand/hudhud-messenger.png'),
  dark: require('../../assets/brand/hudhud-messenger-dark.png'),
};

function CrashScreen({ onRetry, onHome }: { onRetry: () => void; onHome?: () => void }) {
  const { t } = useTranslation();
  const dark = useColorScheme() === 'dark';
  const colors = getColors(dark ? 'dark' : 'light');
  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Image
        source={dark ? HUDHUD.dark : HUDHUD.light}
        style={styles.mascot}
        resizeMode="contain"
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('crash.title')}
      </Text>
      <Text accessibilityLiveRegion="polite" style={[styles.body, { color: colors.text }]}>
        {t('crash.body')}
      </Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={[styles.button, { backgroundColor: colors.primary }]}>
        <Text style={[styles.label, { color: colors.onPrimary }]}>{t('crash.again')}</Text>
      </Pressable>
      {onHome ? (
        <Pressable
          accessibilityRole="button"
          onPress={onHome}
          style={[styles.button, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1.5 }]}
        >
          <Text style={[styles.label, { color: colors.text }]}>{t('crash.home')}</Text>
        </Pressable>
      ) : null}
      </View>
    </View>
  );
}

export class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private again = () => this.setState({ failed: false });

  // index.tsx sends the student to the right place. The failed screen is left, not drawn again.
  private home = () => router.replace('/');

  render() {
    return this.state.failed ? <CrashScreen onRetry={this.again} onHome={this.home} /> : this.props.children;
  }
}

export function RootError({ retry }: { retry: () => Promise<void> }) {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined); // a failed start happens behind the splash screen
  }, []);
  return <CrashScreen onRetry={() => void retry()} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space[4] },
  card: { width: '100%', maxWidth: 420, borderWidth: 1, borderRadius: radius.xl, padding: space[5], gap: space[4] },
  mascot: { width: 140, height: 100, alignSelf: 'center' },
  title: { fontSize: 24, lineHeight: 32, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 17, lineHeight: 26, textAlign: 'center' },
  button: { minHeight: touchMin, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', padding: space[3] },
  label: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
});
