// Skill Labs (FR-113): the labs' own colours and the per-student progress store around every lab screen.
import { Stack } from 'expo-router';

import { LabProvider } from '@/labs/state/LabStore';
import { ThemeProvider } from '@/labs/theme/ThemeProvider';

export default function LabsLayout() {
  return (
    <ThemeProvider>
      <LabProvider>
        <Stack screenOptions={{ headerShown: false }} />
      </LabProvider>
    </ThemeProvider>
  );
}
