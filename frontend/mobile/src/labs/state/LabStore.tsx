// Skill Labs progress (FR-113): kept on the phone only, per student, in the encrypted kv. Nothing uploads.
// Vibration and reduced motion follow the student's own settings under You (FR-97).

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import {
  type GrowthState,
  type LabId,
  type RadarKey,
  type TownUpgradeId,
  applyLevelClear,
  createInitialGrowth,
  parseSavedState,
} from '@/labs/engine/progression';
import { setHapticsEnabled } from '@/labs/services/feedback';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';

interface LabStoreValue {
  growth: GrowthState;
  reduceMotion: boolean;
  clearLevel: (
    labId: LabId,
    levelIndex: number,
    levelCount: number,
    gains: Partial<Record<RadarKey, number>>,
    townUpgrade: TownUpgradeId,
  ) => void;
}

const LabContext = createContext<LabStoreValue | null>(null);

export const labKey = (studentId: string) => `labs:${studentId}`;

export function LabProvider({ children }: { children: ReactNode }) {
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const { effective } = useSettings();
  const [growth, setGrowth] = useState<GrowthState | null>(null);

  useEffect(() => {
    let live = true;
    void getKv().then((kv) => {
      const saved = studentId ? parseSavedState(JSON.stringify(kv.get(labKey(studentId)))) : null;
      if (live) setGrowth(saved?.growth ?? createInitialGrowth());
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  useEffect(() => setHapticsEnabled(effective.haptics), [effective.haptics]);

  if (!growth) return null; // a moment while the kv opens; levels must know what is cleared before they mount

  const clearLevel: LabStoreValue['clearLevel'] = (labId, levelIndex, levelCount, gains, townUpgrade) => {
    const next = applyLevelClear(growth, { labId, levelIndex, levelCount, gains, townUpgrade });
    if (next === growth) return;
    setGrowth(next);
    if (studentId) void getKv().then((kv) => kv.set(labKey(studentId), { version: 1, growth: next }));
  };

  return (
    <LabContext.Provider value={{ growth, reduceMotion: effective.reduceMotion, clearLevel }}>
      {children}
    </LabContext.Provider>
  );
}

export function useLabs(): LabStoreValue {
  const ctx = useContext(LabContext);
  if (!ctx) throw new Error('useLabs must be used inside LabProvider');
  return ctx;
}
