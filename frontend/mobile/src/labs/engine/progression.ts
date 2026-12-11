export type RadarKey = 'logic' | 'spatial' | 'memory' | 'concepts' | 'readiness';

export type LabId =
  | 'circuits'
  | 'bugHunter'
  | 'triage'
  | 'logicGrid'
  | 'spatialNet'
  | 'dispatchMemory'
  | 'algebraScale'
  | 'chemBalance'
  | 'familyTalk'
  | 'mindsetLab';

export type TownUpgradeId = 'solar_grid' | 'tech_hub' | 'clinic_wing' | 'logic_tower' | 'science_lab' | 'town_council';

export interface GrowthState {
  radar: Record<RadarKey, number>;
  completedLabs: LabId[];
  /** Level indexes (0-based) the student has cleared, per lab. */
  completedLevels: Partial<Record<LabId, number[]>>;
  townUpgrades: TownUpgradeId[];
}

/** What survives an app reload (kept on the phone only, per student). */
export interface SavedState {
  version: 1;
  growth: GrowthState;
}

export type BadgeTier = 'none' | 'starter' | 'skilled' | 'master';

/** Everyone starts on the same words ("Starting"); labs grow the radar from there. */
export const BASELINE_RADAR: Record<RadarKey, number> = { logic: 30, spatial: 30, memory: 30, concepts: 30, readiness: 30 };

export const TOWN_UPGRADE_LABELS: Record<TownUpgradeId, string> = {
  solar_grid: 'Solar Micro-Grid',
  tech_hub: 'Naya Tech Hub',
  clinic_wing: 'Community Clinic Wing',
  logic_tower: 'Observatory & Logic Lab',
  science_lab: 'School Science Lab',
  town_council: 'Family Council Hall',
};

export function createInitialGrowth(): GrowthState {
  return { radar: { ...BASELINE_RADAR }, completedLabs: [], completedLevels: {}, townUpgrades: [] };
}

export const LAB_IDS: LabId[] = [
  'circuits', 'bugHunter', 'triage', 'logicGrid', 'spatialNet',
  'dispatchMemory', 'algebraScale', 'chemBalance', 'familyTalk', 'mindsetLab',
];

const RADAR_KEYS: RadarKey[] = ['logic', 'spatial', 'memory', 'concepts', 'readiness'];

/** First clear of a level grows the radar a little and unlocks a town upgrade; replays change nothing. */
export function applyLevelClear(
  state: GrowthState,
  clear: {
    labId: LabId;
    levelIndex: number;
    levelCount: number;
    gains: Partial<Record<RadarKey, number>>;
    townUpgrade: TownUpgradeId;
  },
): GrowthState {
  const done = state.completedLevels[clear.labId] ?? [];
  if (done.includes(clear.levelIndex)) return state;

  const levels = [...done, clear.levelIndex].sort((a, b) => a - b);
  const radar = { ...state.radar };
  for (const [key, delta] of Object.entries(clear.gains) as [RadarKey, number][]) {
    radar[key] = Math.min(100, Math.max(0, radar[key] + delta));
  }
  const allDone = levels.length >= clear.levelCount;

  return {
    ...state,
    radar,
    completedLevels: { ...state.completedLevels, [clear.labId]: levels },
    completedLabs:
      allDone && !state.completedLabs.includes(clear.labId) ? [...state.completedLabs, clear.labId] : state.completedLabs,
    townUpgrades: state.townUpgrades.includes(clear.townUpgrade)
      ? state.townUpgrades
      : [...state.townUpgrades, clear.townUpgrade],
  };
}

/** A level is open if it is the first, already cleared, or the one after a cleared level. */
export function isLevelOpen(cleared: number[], index: number): boolean {
  return index === 0 || cleared.includes(index) || cleared.includes(index - 1);
}

export function badgeTier(clearedCount: number, levelCount: number): BadgeTier {
  if (clearedCount >= levelCount) return 'master';
  if (clearedCount * 2 >= levelCount) return 'skilled';
  if (clearedCount >= 1) return 'starter';
  return 'none';
}

/** Words, never numbers, for ability on the Growth Radar. */
export function radarBand(value: number): 'starting' | 'growing' | 'steady' | 'strong' {
  if (value >= 80) return 'strong';
  if (value >= 60) return 'steady';
  if (value >= 40) return 'growing';
  return 'starting';
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Reads saved JSON back, dropping anything malformed so a bad save can never crash the app. */
export function parseSavedState(raw: string | null): SavedState | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const d = data as { version?: unknown; growth?: Partial<GrowthState> };
  const g = d.growth;
  if (d.version !== 1 || !g || typeof g !== 'object') return null;

  const radar = { ...BASELINE_RADAR };
  for (const k of RADAR_KEYS) {
    const v = (g.radar as Record<string, unknown> | undefined)?.[k];
    if (isNum(v)) radar[k] = Math.min(100, Math.max(0, v));
  }
  const completedLevels: GrowthState['completedLevels'] = {};
  for (const lab of LAB_IDS) {
    const v = (g.completedLevels as Record<string, unknown> | undefined)?.[lab];
    if (Array.isArray(v)) completedLevels[lab] = v.filter((n): n is number => isNum(n) && n >= 0 && n < 20);
  }
  const upgradeIds = Object.keys(TOWN_UPGRADE_LABELS);
  return {
    version: 1,
    growth: {
      radar,
      completedLevels,
      completedLabs: Array.isArray(g.completedLabs) ? g.completedLabs.filter((l) => LAB_IDS.includes(l)) : [],
      townUpgrades: Array.isArray(g.townUpgrades) ? g.townUpgrades.filter((u) => upgradeIds.includes(u)) : [],
    },
  };
}
