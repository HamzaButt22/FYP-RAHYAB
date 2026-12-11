import type { LabId } from '@/engine/progression';

import { algebraScaleTheme } from './algebraScale';
import { bugHunterTheme } from './bugHunter';
import { chemBalanceTheme } from './chemBalance';
import { dispatchMemoryTheme } from './dispatchMemory';
import { familyTalkTheme } from './familyTalk';
import { logicGridTheme } from './logicGrid';
import { mindsetLabTheme } from './mindsetLab';
import { solarTheme } from './solar';
import { spatialNetTheme } from './spatialNet';
import { triageTheme } from './triage';
import type { GameTheme } from './types';

export const GAME_THEMES: Record<LabId, GameTheme> = {
  solar: solarTheme,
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
