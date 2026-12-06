// The start address ("/"): sends the student to the right place for where they are.
// Each group is also locked with Stack.Protected in _layout.tsx, so a deep link cannot skip a step.

import { Redirect } from 'expo-router';

import { useAppState } from '@/state/AppState';

export default function Start() {
  const { session, onboardingDone, needsPin, profiles } = useAppState();
  if (!session) return <Redirect href={profiles.length > 0 ? '/profiles' : '/welcome'} />;
  if (!onboardingDone) return <Redirect href="/consent" />;
  if (needsPin) return <Redirect href="/pin" />;
  return <Redirect href="/home" />;
}
