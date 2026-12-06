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
  townUpgrades: TownUpgradeId[];
  coopCount: number;
}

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
    townUpgrades: [],
    coopCount: INITIAL_COOP_PROGRESS,
  };
}

export function recommendedLabIds(preset: BlueprintPreset): LabId[] {
  return [...preset.recommendedLabs];
}

export function applyLabCompletion(
  state: GrowthState,
  completion: {
    labId: LabId;
    gains: Partial<Record<RadarKey, number>>;
    townUpgrade: TownUpgradeId;
    coopIncrement?: number;
  },
): GrowthState {
  const nextRadar = { ...state.radar };
  for (const [key, delta] of Object.entries(completion.gains) as [RadarKey, number][]) {
    nextRadar[key] = Math.min(100, Math.max(0, nextRadar[key] + delta));
  }

  const completedLabs = state.completedLabs.includes(completion.labId)
    ? state.completedLabs
    : [...state.completedLabs, completion.labId];

  const townUpgrades = state.townUpgrades.includes(completion.townUpgrade)
    ? state.townUpgrades
    : [...state.townUpgrades, completion.townUpgrade];

  return {
    ...state,
    radar: nextRadar,
    completedLabs,
    townUpgrades,
    coopCount: state.coopCount + (completion.coopIncrement ?? 1),
  };
}
