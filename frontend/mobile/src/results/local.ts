// The provisional on-device result (FR-49): when the phone is offline, Results ranks the paths here with the
// TypeScript copy of the server scorer (scorer.ts, stages.ts), from what this phone kept: the journal's choices
// (diary/journal.ts), the puzzle answers kept below, the scored weeks and the last profile the server sent.
// It is marked `local` and replaced by the server result the next time Results is opened online. Pure apart
// from the kv store; tested with `pnpm test` (local.test.ts).

import { scoreInterests } from '../diary/journal.ts';
import { RIASEC_ORDER, type RiasecCode } from '../game/picks.ts';
import type { EventSink } from '../game/run.ts';
import type { PathCard, ResultState } from './format.ts';
import {
  InsufficientEvidence,
  NotSupported,
  puzzleAnswer,
  scoreAbilities,
  type Answer,
  type Context,
  type ScoringData,
  type StreamsData,
} from './scorer.ts';
import { guide, type StagesData } from './stages.ts';
import type { CoursesData } from '../library/courses.ts';

type Kv = {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
};

interface PuzzleLog {
  v: 1;
  /** Valley Explorer sends an item's difficulty when it shows it; the first one counts, as on the server. */
  shown: Record<string, unknown>;
  answers: Answer[];
}

/** Far more answers than four weeks of puzzles give; a cap keeps the record small if something loops. */
const MAX_ANSWERS = 5000;
const keyFor = (studentId: string) => `puzzles:${studentId}`;

function loadLog(kv: Kv, studentId: string): PuzzleLog {
  const raw = kv.get<PuzzleLog>(keyFor(studentId));
  return raw && raw.v === 1 && Array.isArray(raw.answers) && raw.shown ? raw : { v: 1, shown: {}, answers: [] };
}

export function loadAnswers(kv: Kv, studentId: string): Answer[] {
  return studentId ? loadLog(kv, studentId).answers : [];
}

/** A restarted game's puzzles no longer count: drops every answer whose item id starts with `prefix`. */
export function dropPuzzles(kv: Kv, studentId: string, prefix: string): void {
  const log = loadLog(kv, studentId);
  kv.set(keyFor(studentId), {
    v: 1,
    shown: Object.fromEntries(Object.entries(log.shown).filter(([item]) => !item.startsWith(prefix))),
    answers: log.answers.filter((a) => !a.item_id.startsWith(prefix)),
  } satisfies PuzzleLog);
}

/**
 * Passes every event on to `sink` and keeps this student's scored puzzle answers (`task_result`, with the
 * difficulty from `task_item_presented`) in the encrypted local database. Practice and accessible-mode runs
 * are never scored (FR-14, FR-98), as on the server. A failed write never stops the game or the outbox.
 */
export function puzzleSink(sink: EventSink, kv: Kv, studentId: string): EventSink {
  let log: PuzzleLog | null = null;
  return {
    add(event) {
      sink.add(event);
      const item = event.item_id;
      const data = event.data ?? {};
      if (!studentId || !item || event.practice || event.a11y_mode) return;
      try {
        if (event.event_type === 'task_item_presented') {
          log ??= loadLog(kv, studentId);
          if (item in log.shown) return;
          log.shown[item] = data.difficulty ?? null;
        } else if (event.event_type === 'task_result' && typeof data.family === 'string') {
          log ??= loadLog(kv, studentId);
          log.answers = [...log.answers, puzzleAnswer(item, data, log.shown[item])].slice(-MAX_ANSWERS);
        } else return;
        kv.set(keyFor(studentId), log);
      } catch {
        // keep playing; the server result does not depend on this copy
      }
    },
  };
}

export interface LocalInputs {
  profile: Omit<Context, 'weeks_played'>;
  /** Class 11-12: the Matric group from before, when the student's profile has it. */
  previousGroup?: string | null;
  choices: readonly { pair: string; picked: RiasecCode }[];
  answers: readonly Answer[];
  weeks: number;
  /** The work values picked every time in the value moments (game/values.ts chosenValues). */
  values: string[];
}

/** The Results state for this phone's own data, in the same shape as the server's answer. */
export function localResult(
  inputs: LocalInputs,
  streams: StreamsData,
  scoring: ScoringData,
  stages: StagesData,
  courses: CoursesData
): ResultState {
  try {
    const { profile } = inputs;
    const r = guide(
      inputs.choices,
      { ...profile, weeks_played: inputs.weeks },
      scoreAbilities(inputs.answers),
      streams,
      scoring,
      stages,
      courses,
      inputs.previousGroup ?? null
    );
    const { theta } = scoreInterests(inputs.choices);
    return {
      kind: 'ready',
      result: {
        id: 'local',
        local: true,
        provisional: true,
        mode: r.mode,
        confidence: r.confidence,
        ranked: r.ranked as unknown as PathCard[],
        guidance: r.guidance,
        current_fit: null,
        situation: profile.situation,
        weeks_played: inputs.weeks,
        values: inputs.values,
        top_interests: [...RIASEC_ORDER].sort((a, b) => theta[b] - theta[a]).slice(0, 2),
        created_at: new Date().toISOString(),
      },
    };
  } catch (e) {
    if (e instanceof InsufficientEvidence) return { kind: 'more_play', reason: e.reason };
    if (e instanceof NotSupported) return { kind: 'not_supported' };
    throw e;
  }
}
