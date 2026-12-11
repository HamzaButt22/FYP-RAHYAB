/**
 * Public API of the Valley Explorer module inside the Rahyaab app. The app imports ONLY from here
 * (src/game/modules/valleyExplorer.tsx).
 *
 *   <ValleyExplorer adapter={adapter} />
 *
 * Ported from archive/games/G1-valley-explorer (GAME_VERSION ve-2.2.0). The original folder is kept unchanged; changes made
 * for the app are listed in docs/game/GAMES_INTEGRATION.md.
 */
export { ValleyExplorer } from './ValleyExplorer';
export type { RahYaabHostAdapter } from './adapter.ts';
export type { AssessmentEvent, EventType, LevelId } from './contract/events.ts';
export { JOURNEY } from './core/journey.ts';
export type { KeyValueStore } from './services/storage.ts';
