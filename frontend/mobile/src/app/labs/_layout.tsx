// Skill Labs (FR-113): the labs' own colours and the per-student progress store around every lab screen.
// Off in pilot builds (labs/flag.ts), so a deep link lands on Home instead.
import { Redirect, Stack } from 'expo-router';

import { SKILL_LABS } from '@/labs/flag';
import { LabProvider } from '@/labs/state/LabStore';
import { ThemeProvider } from '@/labs/theme/ThemeProvider';

export default function LabsLayout() {
  if (!SKILL_LABS) return <Redirect href="/home" />;
  return (
    <ThemeProvider>
      <LabProvider>
        <Stack screenOptions={{ headerShown: false }} />
      </LabProvider>
    </ThemeProvider>
  );
}
