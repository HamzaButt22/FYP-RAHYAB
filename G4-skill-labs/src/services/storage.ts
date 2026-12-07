import AsyncStorage from '@react-native-async-storage/async-storage';

import { type SavedState, parseSavedState } from '@/engine/progression';

const STORAGE_KEY = 'rahyaab.skill_labs.v1';

export async function loadSaved(): Promise<SavedState | null> {
  try {
    return parseSavedState(await AsyncStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export async function save(state: SavedState): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Best effort: the demo still plays if the phone refuses to save.
  }
}
