// The signed-in student's journal and week progress, read again each time the screen comes into view.

import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { ACTIVE_PLAN, loadProgress } from '@/game/progress';
import type { Progress } from '@/game/weekLoop';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import type { Journal } from './journal';
import { loadJournal } from './store';

export interface JournalState {
  journal: Journal;
  progress: Progress;
}

export function useJournal(): JournalState | null {
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [state, setState] = useState<JournalState | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void getKv()
        .then((kv) => {
          if (live) setState({ journal: loadJournal(kv, studentId), progress: loadProgress(kv, studentId, ACTIVE_PLAN) });
        })
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [studentId]),
  );
  return state;
}
