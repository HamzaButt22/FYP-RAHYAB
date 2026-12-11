// The bundled learning-check packs (FR-112), copied from design/game/frameworks/checks by `pnpm streams`.
import { checkTopics } from '@/library/topics';

import preEngineering from './packs/pre_engineering.json';
import preMedical from './packs/pre_medical.json';
import type { CheckPack } from './score';

export const PACKS = [preMedical, preEngineering] as unknown as CheckPack[];
export const CHECK_TOPICS = checkTopics(PACKS);
