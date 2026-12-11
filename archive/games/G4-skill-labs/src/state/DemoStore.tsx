import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';

import {
  BLUEPRINT_PRESETS,
  type BlueprintPreset,
  type GrowthState,
  type LabId,
  type RadarKey,
  type TownUpgradeId,
  applyLevelClear,
  createInitialGrowth,
} from '@/engine/progression';
import { setHapticsEnabled } from '@/services/feedback';
import { loadSaved, save } from '@/services/storage';

interface DemoStoreValue {
  ready: boolean;
  preset: BlueprintPreset;
  growth: GrowthState;
  hapticsOn: boolean;
  reduceMotion: boolean;
  selectPreset: (id: string) => void;
  clearLevel: (
    labId: LabId,
    levelIndex: number,
    levelCount: number,
    gains: Partial<Record<RadarKey, number>>,
    townUpgrade: TownUpgradeId,
  ) => void;
  setHaptics: (on: boolean) => void;
  resetDemo: () => void;
}

const DemoContext = createContext<DemoStoreValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [growth, setGrowth] = useState<GrowthState>(() => createInitialGrowth(BLUEPRINT_PRESETS[0]));
  const [hapticsOn, setHapticsOn] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  const loaded = useRef(false);
  const preset = BLUEPRINT_PRESETS.find((p) => p.id === growth.presetId) ?? BLUEPRINT_PRESETS[0];

  useEffect(() => {
    void loadSaved().then((saved) => {
      if (saved) {
        setGrowth(saved.growth);
        setHapticsOn(saved.hapticsOn);
      }
      loaded.current = true;
      setReady(true);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    setHapticsEnabled(hapticsOn);
    if (loaded.current) void save({ version: 1, growth, hapticsOn });
  }, [growth, hapticsOn]);

  const value: DemoStoreValue = {
    ready,
    preset,
    growth,
    hapticsOn,
    reduceMotion,
    selectPreset: (id) => {
      const found = BLUEPRINT_PRESETS.find((p) => p.id === id) ?? BLUEPRINT_PRESETS[0];
      setGrowth(createInitialGrowth(found));
    },
    clearLevel: (labId, levelIndex, levelCount, gains, townUpgrade) =>
      setGrowth((prev) => applyLevelClear(prev, { labId, levelIndex, levelCount, gains, townUpgrade })),
    setHaptics: setHapticsOn,
    resetDemo: () => setGrowth(createInitialGrowth(preset)),
  };

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoStoreValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside DemoProvider');
  return ctx;
}
