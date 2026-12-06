// Every game module in the app. Adding a module is one import and one line here: the week loop, the
// outbox and the results never change for it (NFR-52). The game lab lists exactly these.

import type { GameModule } from './contract.ts';
import { calibrationBlock } from './modules/calibrationBlock.tsx';
import { inkStory } from './modules/inkStory.tsx';
import { valleyExplorer } from './modules/valleyExplorer.tsx';
import { melaGame } from './modules/melaGame.tsx';
import { nayaShehar } from './modules/nayaShehar.tsx';
import { samplePickOne } from './modules/samplePickOne.tsx';
import { valueMoment } from './modules/valueMoment.tsx';

export const GAME_MODULES: GameModule[] = [inkStory, valleyExplorer, melaGame, nayaShehar, samplePickOne, calibrationBlock, valueMoment];

export function findModule(id: string): GameModule | undefined {
  return GAME_MODULES.find((m) => m.id === id);
}
