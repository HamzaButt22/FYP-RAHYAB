import type { LabId } from '@/labs/engine/progression';

import { algebraScaleTheme } from './algebraScale';
import { bugHunterTheme } from './bugHunter';
import { chemBalanceTheme } from './chemBalance';
import { dispatchMemoryTheme } from './dispatchMemory';
import { familyTalkTheme } from './familyTalk';
import { logicGridTheme } from './logicGrid';
import { mindsetLabTheme } from './mindsetLab';
import { spatialNetTheme } from './spatialNet';
import { triageTheme } from './triage';
import type { GameTheme } from './types';

// Labs rebuilt on the shared bench (labs/kit) have no game theme of their own.
export const GAME_THEMES: Partial<Record<LabId, GameTheme>> = {
  bugHunter: bugHunterTheme,
  triage: triageTheme,
  logicGrid: logicGridTheme,
  spatialNet: spatialNetTheme,
  dispatchMemory: dispatchMemoryTheme,
  algebraScale: algebraScaleTheme,
  chemBalance: chemBalanceTheme,
  familyTalk: familyTalkTheme,
  mindsetLab: mindsetLabTheme,
};
