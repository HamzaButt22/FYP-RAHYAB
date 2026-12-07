export type RadarKey = 'logic' | 'spatial' | 'memory' | 'concepts' | 'readiness';

export type LabId =
  | 'solar'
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

export interface BlueprintPreset {
  id: string;
  studentName: string;
  gradeLabel: string;
  hollandCode: string;
  topStream: string;
  planB: string;
  focusNote: string;
  baselineRadar: Record<RadarKey, number>;
  recommendedLabs: LabId[];
}

export interface GrowthState {
  presetId: string;
  radar: Record<RadarKey, number>;
  completedLabs: LabId[];
  /** Level indexes (0-based) the student has cleared, per lab. */
  completedLevels: Partial<Record<LabId, number[]>>;
  townUpgrades: TownUpgradeId[];
  coopCount: number;
}

/** What survives an app reload. */
export interface SavedState {
  version: 1;
  growth: GrowthState;
  hapticsOn: boolean;
}

export type BadgeTier = 'none' | 'starter' | 'skilled' | 'master';

export const INITIAL_COOP_PROGRESS = 38;
export const COOP_GOAL = 50;

export const BLUEPRINT_PRESETS: BlueprintPreset[] = [
  {
    id: 'eng_ics',
    studentName: 'Ayaan (Class 9)',
    gradeLabel: 'Pre-Engineering / ICS Fit',
    hollandCode: 'R-I-C',
    topStream: 'FSc Pre-Engineering',
    planB: 'ICS (Physics + CS)',
    focusNote: 'High spatial curiosity. Try Solar Grid, Bug Hunter, and Spatial Rotation to verify daily fit.',
    baselineRadar: { logic: 52, spatial: 58, memory: 45, concepts: 40, readiness: 42 },
    recommendedLabs: ['solar', 'bugHunter', 'spatialNet', 'algebraScale'],
  },
  {
    id: 'med_health',
    studentName: 'Zoya (Class 10)',
    gradeLabel: 'Pre-Medical / Allied Health Fit',
    hollandCode: 'I-S-R',
    topStream: 'FSc Pre-Medical',
    planB: 'Allied Health / Nursing',
    focusNote: 'Strong helping & science drive. Try Clinic Triage, Reaction Lab, and Family Talk.',
    baselineRadar: { logic: 48, spatial: 40, memory: 54, concepts: 46, readiness: 50 },
    recommendedLabs: ['triage', 'chemBalance', 'dispatchMemory', 'familyTalk'],
  },
  {
    id: 'comm_design',
    studentName: 'Hamza (Class 8)',
    gradeLabel: 'ICS / Commerce & Design Fit',
    hollandCode: 'A-E-C',
    topStream: 'Matric Computer + Commerce',
    planB: 'ICS / Visual Design',
    focusNote: 'Creative organiser. Build logic confidence with Deduction Vault, Algebra Scale, and Mindset Lab.',
    baselineRadar: { logic: 38, spatial: 50, memory: 48, concepts: 36, readiness: 55 },
    recommendedLabs: ['bugHunter', 'logicGrid', 'algebraScale', 'mindsetLab'],
  },
];

export const TOWN_UPGRADE_LABELS: Record<TownUpgradeId, string> = {
  solar_grid: 'Solar Micro-Grid',
  tech_hub: 'Naya Tech Hub',
  clinic_wing: 'Community Clinic Wing',
  logic_tower: 'Observatory & Logic Lab',
  science_lab: 'School Science Lab',
  town_council: 'Family Council Hall',
};

export function createInitialGrowth(preset: BlueprintPreset): GrowthState {
  return {
    presetId: preset.id,
    radar: { ...preset.baselineRadar },
    completedLabs: [],
    completedLevels: {},
    townUpgrades: [],
    coopCount: INITIAL_COOP_PROGRESS,
  };
}

export function recommendedLabIds(preset: BlueprintPreset): LabId[] {
  return [...preset.recommendedLabs];
}

export const LAB_IDS: LabId[] = [
  'solar', 'bugHunter', 'triage', 'logicGrid', 'spatialNet',
  'dispatchMemory', 'algebraScale', 'chemBalance', 'familyTalk', 'mindsetLab',
];

const RADAR_KEYS: RadarKey[] = ['logic', 'spatial', 'memory', 'concepts', 'readiness'];

/** First clear of a level grows the radar a little and adds one to the class quest; replays change nothing. */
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
    coopCount: state.coopCount + 1,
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
  const d = data as { version?: unknown; growth?: Partial<GrowthState>; hapticsOn?: unknown };
  const g = d.growth;
  if (d.version !== 1 || !g || typeof g !== 'object') return null;
  const preset = BLUEPRINT_PRESETS.find((p) => p.id === g.presetId);
  if (!preset) return null;

  const radar = { ...preset.baselineRadar };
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
    hapticsOn: d.hapticsOn !== false,
    growth: {
      presetId: preset.id,
      radar,
      completedLevels,
      completedLabs: Array.isArray(g.completedLabs) ? g.completedLabs.filter((l) => LAB_IDS.includes(l)) : [],
      townUpgrades: Array.isArray(g.townUpgrades) ? g.townUpgrades.filter((u) => upgradeIds.includes(u)) : [],
      coopCount: isNum(g.coopCount) ? g.coopCount : INITIAL_COOP_PROGRESS,
    },
  };
}
