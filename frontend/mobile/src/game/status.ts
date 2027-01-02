// How far the student is in each of the three games (FR-117 to FR-119), measured from each game's own save on
// this phone, never guessed. The same calculation for everyone, and the same as the server's (completion.py):
//
//   Valley Explorer   its 8 stops and the closing reflection                          9 units
//   Apna Mela         each finished stall visit (15) and answered card (20)          35 units
//   Naya Shehar       every step of its four scored weeks (30 + 29 + 30 + 29)       118 units
//
// Percent = done / total rounded down. 100% only when every step of the game is finished, so an unfinished game
// shows 99% at most, and a finished one always shows 100%. Practice never counts.
// Pure TypeScript: tested with `pnpm test` (status.test.ts).

import { gamePrefix, scopeFor, type LocalKv } from './localStore.ts';
import { buildWeekPlan } from './shehar/game/progression/sessionPlan.ts';
import { gameBegun, gameDone, type Progress, type WeekPlan } from './weekLoop.ts';

export const GAME_IDS = ['valley-explorer', 'apna-mela', 'naya-shehar'] as const;
export type GameId = (typeof GAME_IDS)[number];
export const isGame = (id: unknown): id is GameId => GAME_IDS.includes(id as GameId);

export type GameStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export interface GameState {
  id: GameId;
  status: GameStatus;
  done: number;
  total: number;
  percent: number;
  /** A game that can be resumed or restarted: begun and not finished. */
  begun: boolean;
}

type Reader = Pick<LocalKv, 'get' | 'keys'>;

const STORAGE: Record<GameId, 'valley' | 'mela' | 'shehar'> = {
  'valley-explorer': 'valley',
  'apna-mela': 'mela',
  'naya-shehar': 'shehar',
};
const SCORED_WEEKS = [1, 2, 3, 4] as const;
const weekLength = (week: (typeof SCORED_WEEKS)[number]) => buildWeekPlan(week).length;

export const TOTAL_UNITS: Record<GameId, number> = {
  'valley-explorer': 9,
  'apna-mela': 35,
  'naya-shehar': SCORED_WEEKS.reduce((sum, w) => sum + weekLength(w), 0),
};

/** Where one game's save lives for one student. Everything under it belongs to that game only. */
export const savePrefix = (game: GameId, studentId: string): string => gamePrefix(STORAGE[game], scopeFor(studentId));

const size = (x: unknown): number => (Array.isArray(x) ? x.length : 0);

/** Two of the games write their records as JSON text. */
function parsed(kv: Reader, key: string): Record<string, unknown> | null {
  const raw = kv.get<unknown>(key);
  if (typeof raw !== 'string') return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null; // a broken save counts as nothing done; the game itself says what is wrong
  }
}

const MEASURE: Record<GameId, (kv: Reader, prefix: string) => number> = {
  'valley-explorer': (kv, prefix) => {
    const session = kv.get<unknown>(`${prefix}ve:active`);
    const journey = typeof session === 'string' ? parsed(kv, `${prefix}ve:${session}:journey`) : null;
    return journey ? Math.min(8, size(journey.completed)) + (journey.reflectionDone === true ? 1 : 0) : 0;
  },
  'apna-mela': (kv, prefix) => {
    const profile = parsed(kv, `${prefix}apna_mela.v1.profile`);
    const answers = parsed(kv, `${prefix}apna_mela.v1.riasec`);
    return Math.min(15, size(profile?.board)) + Math.min(20, size(answers?.what));
  },
  'naya-shehar': (kv, prefix) => {
    const finished = kv.get<{ completedAt?: Record<string, number> }>(`${prefix}schedule`)?.completedAt ?? {};
    const session = kv.get<{ week?: number; stepIndex?: number }>(`${prefix}session`);
    return SCORED_WEEKS.reduce((sum, w) => {
      if (finished[w] !== undefined) return sum + weekLength(w);
      return session?.week === w ? sum + Math.min(weekLength(w), Math.max(0, Number(session.stepIndex) || 0)) : sum;
    }, 0);
  },
};

export function gameState(kv: Reader, studentId: string, plan: WeekPlan, progress: Progress, id: GameId): GameState {
  const total = TOTAL_UNITS[id];
  if (gameDone(plan, progress, id)) return { id, status: 'completed', done: total, total, percent: 100, begun: false };
  const prefix = savePrefix(id, studentId);
  const done = Math.min(total - 1, MEASURE[id](kv, prefix));
  const begun = done > 0 || gameBegun(plan, progress, id) || kv.keys(prefix).length > 0;
  const status = (progress.skipped ?? []).includes(id) ? 'skipped' : begun ? 'in_progress' : 'not_started';
  return { id, status, done, total, percent: Math.floor((100 * done) / total), begun };
}

export const gameStates = (kv: Reader, studentId: string, plan: WeekPlan, progress: Progress): GameState[] =>
  GAME_IDS.map((id) => gameState(kv, studentId, plan, progress, id));

/** The average over the three games: 100 only when each is 100. */
export const overallPercent = (games: readonly GameState[]): number =>
  games.length ? Math.floor(games.reduce((sum, g) => sum + g.percent, 0) / games.length) : 0;

export const allCompleted = (games: readonly GameState[]): boolean => games.every((g) => g.status === 'completed');
