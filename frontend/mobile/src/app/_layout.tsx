// Root of the app: loads the brand fonts and saved settings behind the splash screen, then sends the
// student to the right place: "Who's playing?" (S-19), onboarding (S-02, S-03), the family OK (S-04), a PIN
// when the phone is shared, or the main tabs. The
// interface is English only (ADR-0016). Each group is locked with Stack.Protected, so a deep link cannot skip joining.

import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { AtkinsonHyperlegible_400Regular } from '@expo-google-fonts/atkinson-hyperlegible';
import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import '@/i18n';
import { DialogHost } from '@/components/dialog';
import { RootError, ScreenBoundary } from '@/components/CrashScreen';
import { SettingsProvider, useSettings } from '@/settings/SettingsProvider';
import { AppStateProvider, useAppState } from '@/state/AppState';
import { useStopReadingInBackground } from '@/speech/reader';
import { useBackgroundSync } from '@/sync/runtime';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

SplashScreen.preventAutoHideAsync().catch(() => undefined); // already hidden on a fast reload

/** expo-router shows this when anything above the screens fails, e.g. the phone's storage at start-up. */
export { RootError as ErrorBoundary };

function Navigation() {
  const { ready, session, onboardingDone, needsPin, profiles } = useAppState();
  const { colors, scheme } = useTheme();
  useBackgroundSync(session?.studentId ?? null, session?.consentState ?? null);
  useStopReadingInBackground();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;
  return (
    <>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
        screenLayout={({ children }) => <ScreenBoundary>{children}</ScreenBoundary>}
      >
        <Stack.Screen name="index" />
        <Stack.Protected guard={!session && profiles.length > 0}>
          <Stack.Screen name="profiles" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="consent" />
          <Stack.Screen name="pin" />
        </Stack.Protected>
        <Stack.Protected guard={!!session && onboardingDone && !needsPin}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="stream/[id]" />
          <Stack.Screen name="career/[code]" />
          <Stack.Screen name="labs" />
          <Stack.Screen name="check/[topic]" />
          <Stack.Screen name="my-courses" />
        </Stack.Protected>
        {/* No game and no result before the family's OK (FR-05); a link to one opens Home instead. */}
        <Stack.Protected guard={!!session && onboardingDone && !needsPin && session.consentState === 'granted'}>
          <Stack.Screen name="results" />
          <Stack.Screen name="play" />
          <Stack.Screen name="activities" />
          <Stack.Screen name="letter" />
          <Stack.Screen name="week/[n]/diary" />
        </Stack.Protected>
        <Stack.Protected guard={__DEV__}>
          <Stack.Screen name="game-lab" />
        </Stack.Protected>
      </Stack>
      <DialogHost />
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_800ExtraBold,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    AtkinsonHyperlegible_400Regular,
  });
  // If a font fails to load, carry on with the system font rather than a blank screen.
  if (!fontsLoaded && !fontError) return null;

  return (
    <AppStateProvider>
      <Themed>
        <Navigation />
      </Themed>
    </AppStateProvider>
  );
}

/** Settings belong to the signed-in student (FR-97); the theme follows their high-contrast setting. */
function Themed({ children }: { children: React.ReactNode }) {
  const { session } = useAppState();
  return (
    <SettingsProvider studentId={session?.studentId ?? null}>
      <ThemeFromSettings>{children}</ThemeFromSettings>
    </SettingsProvider>
  );
}

function ThemeFromSettings({ children }: { children: React.ReactNode }) {
  const { settings } = useSettings();
  return <ThemeProvider highContrast={settings.highContrast}>{children}</ThemeProvider>;
}
