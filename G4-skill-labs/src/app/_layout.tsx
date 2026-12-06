import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DemoProvider } from '@/state/DemoStore';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

function RootStack() {
  const { scheme } = useTheme();
  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <DemoProvider>
          <RootStack />
        </DemoProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
