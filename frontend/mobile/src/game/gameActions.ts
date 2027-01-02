// Resume, restart and skip (FR-117, FR-118) on this phone, and what the server is told about each game.
//
// A restart clears one game only: its save, its finished steps, and its own answers in the journal (the
// diary and the letter) and in the puzzle list (the offline result). Nothing that was uploaded is deleted:
// the new attempt's id tells the server which answers are from before it and no longer count.
// Pure apart from the kv store; tested with `pnpm test` (gameActions.test.ts).

import { loadJournal } from '../diary/store.ts';
import { dropPuzzles } from '../results/local.ts';
import type { LocalKv } from './localStore.ts';
import { uuidv7 } from './run.ts';
import { GAME_IDS, gameStates, savePrefix, type GameId } from './status.ts';
import { markGameDone, restartGame, type Progress, type WeekPlan } from './weekLoop.ts';

/** Every puzzle item of a game starts with its own word (valleyBridge.ts, sheharBridge.ts); Mela has none. */
const PUZZLE_PREFIX: Record<GameId, string | null> = {
  'valley-explorer': 'valley_',
  'apna-mela': null,
  'naya-shehar': 'shehar_',
};

export function restart(kv: LocalKv, studentId: string, plan: WeekPlan, p: Progress, game: GameId, now: number): Progress {
  for (const key of kv.keys(savePrefix(game, studentId))) kv.remove(key);
  for (const week of plan.weeks) {
    for (const step of week.steps) if (step.module === game) kv.remove(`module:${studentId}:${step.id}`);
  }
  const journal = loadJournal(kv, studentId);
  const choices = journal.choices.filter((c) => c.module !== game);
  if (choices.length !== journal.choices.length) kv.set(`journal:${studentId}`, { ...journal, choices });
  const prefix = PUZZLE_PREFIX[game];
  if (prefix) dropPuzzles(kv, studentId, prefix);
  const next = restartGame(plan, p, game, uuidv7(now));
  kv.set(`progress:${studentId}`, next);
  return next;
}

/** One game as PUT /v1/me/games takes it. */
export interface GameReport {
  game_id: GameId;
  status: 'not_started' | 'in_progress' | 'completed' | 'skipped';
  done_units: number;
  total_units: number;
  attempt_from?: string;
}

export function reports(kv: LocalKv, studentId: string, plan: WeekPlan, p: Progress): GameReport[] {
  return gameStates(kv, studentId, plan, p).map((g) => ({
    game_id: g.id,
    status: g.status,
    done_units: g.done,
    total_units: g.total,
    ...(p.attempts?.[g.id] ? { attempt_from: p.attempts[g.id] } : {}),
  }));
}

/** The games as the server answers (GET and PUT /v1/me/games); only the parts the app reads. */
export interface ServerGames {
  games: { game_id: string; status: string; percent: number; evidence_received: boolean }[];
  recorded: boolean;
  eligible: boolean;
}

/**
 * Once per phone: a student who changed phones gets their finished games back. An unfinished game cannot
 * continue here, because its place is saved on the other phone, so it starts again as a new attempt and its
 * earlier answers are not counted twice.
 */
export function restore(plan: WeekPlan, p: Progress, server: ServerGames): Progress {
  let next = p;
  if (server.recorded) {
    for (const id of GAME_IDS) {
      const there = server.games.find((g) => g.game_id === id);
      if (there?.status === 'completed') next = markGameDone(plan, next, id);
      else if (there && there.status !== 'not_started') {
        next = { ...next, attempts: { [id]: uuidv7(p.since ?? Date.now()), ...next.attempts } };
      }
    }
  }
  return { ...next, restored: true };
}
