import { createContext, useContext, useState, type ReactNode } from 'react';

import {
  BLUEPRINT_PRESETS,
  type BlueprintPreset,
  type GrowthState,
  type LabId,
  type RadarKey,
  type TownUpgradeId,
  applyLabCompletion,
  createInitialGrowth,
} from '@/engine/progression';

interface DemoStoreValue {
  preset: BlueprintPreset;
  growth: GrowthState;
  selectPreset: (id: string) => void;
  completeLab: (labId: LabId, gains: Partial<Record<RadarKey, number>>, townUpgrade: TownUpgradeId) => void;
  resetDemo: () => void;
}

const DemoContext = createContext<DemoStoreValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<BlueprintPreset>(BLUEPRINT_PRESETS[0]);
  const [growth, setGrowth] = useState<GrowthState>(() => createInitialGrowth(BLUEPRINT_PRESETS[0]));

  const selectPreset = (id: string) => {
    const found = BLUEPRINT_PRESETS.find((p) => p.id === id) ?? BLUEPRINT_PRESETS[0];
    setPreset(found);
    setGrowth(createInitialGrowth(found));
  };

  const completeLab = (labId: LabId, gains: Partial<Record<RadarKey, number>>, townUpgrade: TownUpgradeId) => {
    setGrowth((prev) => applyLabCompletion(prev, { labId, gains, townUpgrade, coopIncrement: 1 }));
  };

  const resetDemo = () => {
    setGrowth(createInitialGrowth(preset));
  };

  return (
    <DemoContext.Provider value={{ preset, growth, selectPreset, completeLab, resetDemo }}>
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo(): DemoStoreValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside DemoProvider');
  return ctx;
}
