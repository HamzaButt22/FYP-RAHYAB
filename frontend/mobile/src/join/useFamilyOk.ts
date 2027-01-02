// Waiting for the family's OK (FR-05): asks the server when the screen opens, when the app comes back to the front
// and every 20 seconds while the screen is open, so the games open by themselves after the parent approves.

import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

import { useAppState } from '@/state/AppState';
import { checkFamilyOk } from './joinApi';

const EVERY_MS = 20_000;

export function useFamilyOk(): void {
  const { session, consentGranted } = useAppState();
  const studentId = session?.studentId;
  const waiting = session?.consentState !== 'granted';
  useFocusEffect(
    useCallback(() => {
      if (!waiting || !studentId) return;
      let live = true;
      const ask = () => {
        checkFamilyOk()
          .then((ok) => (live && ok === 'granted' ? consentGranted() : undefined))
          .catch(() => undefined);
      };
      ask();
      const timer = setInterval(ask, EVERY_MS);
      const back = AppState.addEventListener('change', (state) => state === 'active' && ask());
      return () => {
        live = false;
        clearInterval(timer);
        back.remove();
      };
    }, [waiting, studentId, consentGranted]),
  );
}
