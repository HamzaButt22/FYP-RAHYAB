import AsyncStorage from '@react-native-async-storage/async-storage';

import type { GrowthState } from '@/engine/progression';

const STORAGE_KEY = 'rahyaab.skill_labs.v2';

export interface StorageBackend {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export async function saveGrowthState(
  state: GrowthState,
  backend: StorageBackend = AsyncStorage,
): Promise<void> {
  try {
    await backend.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Best effort persistence
  }
}

export async function loadGrowthState(
  backend: StorageBackend = AsyncStorage,
): Promise<GrowthState | null> {
  try {
    const raw = await backend.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GrowthState>;
    if (!parsed || typeof parsed.presetId !== 'string' || !parsed.radar) return null;
    return {
      presetId: parsed.presetId,
      radar: parsed.radar,
      completedLabs: Array.isArray(parsed.completedLabs) ? parsed.completedLabs : [],
      completedLevels:
        parsed.completedLevels && typeof parsed.completedLevels === 'object' ? parsed.completedLevels : {},
      townUpgrades: Array.isArray(parsed.townUpgrades) ? parsed.townUpgrades : [],
      coopCount: typeof parsed.coopCount === 'number' ? parsed.coopCount : 38,
    };
  } catch {
    return null;
  }
}

export async function clearGrowthState(backend: StorageBackend = AsyncStorage): Promise<void> {
  try {
    await backend.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
