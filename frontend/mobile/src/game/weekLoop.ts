// The week loop (FR-13-17, FR-52): which step of which week comes next, what is left, and when results open.
//
// A week plan is data: weeks in order, each a list of steps, each step a game module from the registry plus
// the parameters it should show (contract 1.1.0, GameContext.params). The plan comes from the game's
// content; the app only walks through it. Progress is saved after every finished step (FR-15), so closing
// the app resumes at the same step, and the module gets its own saved state back.
//
// A student may also skip a game or play a game out of turn (FR-117, FR-118), so finished steps are kept by id
// (`doneSteps`). `weekIndex` and `stepIndex` still point at the next step in order; they are worked out from
// it. A skipped game keeps its finished steps and is passed over until the student resumes it. Restarting a
// game forgets that game's finished steps only.
// Pure functions, tested with `pnpm test`.

import type { JsonObject } from './contract.ts';

export interface Step {
  /** Unique in the plan, e.g. "w2s3"; also the key for the module's saved progress. */
  id: string;
  module: string;
  params?: JsonObject;
}

export interface Week {
  week: number; // 0 = prologue, then 1-4 (the envelope allows 0-4)
  /** Practice weeks are played but never scored (FR-14: the prologue). */
  practice: boolean;
  steps: Step[];
}

export interface WeekPlan {
  id: string;
  /** Rough minutes per step, for the "time left" estimate on Home (FR-13). */
  minutesPerStep: number;
  weeks: Week[];
}

export interface Progress {
  planId: string;
  /** Index into plan.weeks of the next step to play (plan.weeks.length when nothing is next). */
  weekIndex: number;
  /** Index into that week's steps: the next step to play. */
  stepIndex: number;
  /** Week numbers finished (every step of the week), scored or not. */
  completedWeeks: number[];
  /** Ids of the finished steps, in plan order. Missing in progress saved before January 2027. */
  doneSteps?: string[];
  /** Games (module ids) the student chose to skip for now. Never counted as finished. */
  skipped?: string[];
  /** For each restarted game, the id that marks where the new attempt begins (UUIDv7). */
  attempts?: Record<string, string>;
  /** When this phone first kept progress for this student (ms). */
  since?: number;
  /** This phone has checked once what the server already knew (a student who changed phones). */
  restored?: boolean;
}

/** Scored weeks needed before results open (FR-52). */
export const WEEKS_FOR_RESULTS = 4;

/** The finished steps. Progress from before January 2027 has only a pointer and finished weeks: every step
 * before the pointer was finished then. */
function finished(plan: WeekPlan, p: Progress): Set<string> {
  if (p.doneSteps) return new Set(p.doneSteps);
  const done = new Set<string>();
  for (const [w, week] of plan.weeks.entries()) {
    for (const [i, step] of week.steps.entries()) {
      const before = w < p.weekIndex || (w === p.weekIndex && i < p.stepIndex);
      if (before || p.completedWeeks.includes(week.week)) done.add(step.id);
    }
  }
  return done;
}

/** Works out the pointer and the finished weeks from the finished steps and the skipped games. */
function settle(plan: WeekPlan, p: Progress, done: ReadonlySet<string>, skipped: readonly string[]): Progress {
  const known = plan.weeks.flatMap((w) => w.steps.map((s) => s.id));
  let weekIndex = plan.weeks.length;
  let stepIndex = 0;
  find: for (const [w, week] of plan.weeks.entries()) {
    for (const [i, step] of week.steps.entries()) {
      if (done.has(step.id) || skipped.includes(step.module)) continue;
      [weekIndex, stepIndex] = [w, i];
      break find;
    }
  }
  return {
    ...p,
    planId: plan.id,
    weekIndex,
    stepIndex,
    completedWeeks: plan.weeks.filter((w) => w.steps.every((s) => done.has(s.id))).map((w) => w.week),
    doneSteps: known.filter((id) => done.has(id)),
    skipped: [...skipped],
  };
}

export function startProgress(plan: WeekPlan): Progress {
  return settle(plan, { planId: plan.id, weekIndex: 0, stepIndex: 0, completedWeeks: [] }, new Set(), []);
}

/** Progress from an older app (a pointer and finished weeks) or another plan version stays valid: what was
 * finished stays finished. */
export function fitProgress(plan: WeekPlan, saved: Progress | null): Progress {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return startProgress(plan);
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
  const safe: Progress = {
    ...saved,
    completedWeeks: Array.isArray(saved.completedWeeks) ? saved.completedWeeks : [],
    doneSteps: ids(saved.doneSteps),
    skipped: ids(saved.skipped) ?? [],
  };
  return settle(plan, safe, finished(plan, safe), safe.skipped ?? []);
}

export interface Here {
  week: Week;
  step: Step;
  /** 1-based place of the step in its week. */
  place: number;
  /** Nothing else is left to play in this week after it (skipped games aside). */
  isLast: boolean;
}

/** The next step: in plan order, or the next one of `game` when the student chose a game. */
export function currentStep(plan: WeekPlan, p: Progress, game?: string): Here | null {
  const done = finished(plan, p);
  const open = (s: Step) => !done.has(s.id) && (s.module === game || !(p.skipped ?? []).includes(s.module));
  for (const week of plan.weeks) {
    const i = week.steps.findIndex((s) => open(s) && (!game || s.module === game));
    if (i < 0) continue;
    return { week, step: week.steps[i], place: i + 1, isLast: week.steps.every((s, k) => k === i || !open(s)) };
  }
  return null;
}

/** After a step finished: the new progress, and the week it completed (every step of it, skipped games too). */
export function advance(
  plan: WeekPlan,
  p: Progress,
  stepId?: string,
): { progress: Progress; weekDone: Week | null; allDone: boolean } {
  const id = stepId ?? currentStep(plan, p)?.step.id;
  const week = plan.weeks.find((w) => w.steps.some((s) => s.id === id));
  if (!id || !week) return { progress: p, weekDone: null, allDone: true };
  const progress = settle(plan, p, finished(plan, p).add(id), p.skipped ?? []);
  const done = new Set(progress.doneSteps);
  return {
    progress,
    weekDone: week.steps.every((s) => done.has(s.id)) ? week : null,
    allDone: plan.weeks.every((w) => w.steps.every((s) => done.has(s.id))),
  };
}

const scoredSteps = (plan: WeekPlan, game: string): Step[] =>
  plan.weeks.filter((w) => !w.practice).flatMap((w) => w.steps.filter((s) => s.module === game));

/** Every scored step of the game is finished. */
export function gameDone(plan: WeekPlan, p: Progress, game: string): boolean {
  const steps = scoredSteps(plan, game);
  return steps.length > 0 && steps.every((s) => finished(plan, p).has(s.id));
}

/** At least one scored step of the game is finished. */
export function gameBegun(plan: WeekPlan, p: Progress, game: string): boolean {
  return scoredSteps(plan, game).some((s) => finished(plan, p).has(s.id));
}

/** FR-118: pass over a game for now. Its progress stays; a finished game cannot be skipped. */
export function skipGame(plan: WeekPlan, p: Progress, game: string): Progress {
  if (gameDone(plan, p, game) || (p.skipped ?? []).includes(game)) return p;
  return settle(plan, p, finished(plan, p), [...(p.skipped ?? []), game]);
}

/** Every game is finished or skipped: what is left is shown next, not another step (FR-119). */
export function gamesClosed(plan: WeekPlan, p: Progress, games: readonly string[]): boolean {
  return games.every((g) => gameDone(plan, p, g) || (p.skipped ?? []).includes(g));
}

/** The student plays a skipped game again. */
export function unskipGame(plan: WeekPlan, p: Progress, game: string): Progress {
  return settle(plan, p, finished(plan, p), (p.skipped ?? []).filter((g) => g !== game));
}

/** FR-117: start one unfinished game again from its beginning; every other game keeps its place. */
export function restartGame(plan: WeekPlan, p: Progress, game: string, attempt: string): Progress {
  const mine = new Set(plan.weeks.flatMap((w) => w.steps.filter((s) => s.module === game).map((s) => s.id)));
  const done = new Set([...finished(plan, p)].filter((id) => !mine.has(id)));
  return settle(plan, { ...p, attempts: { ...p.attempts, [game]: attempt } }, done, (p.skipped ?? []).filter((g) => g !== game));
}

/** The student finished this game on another phone: its steps are done here too. */
export function markGameDone(plan: WeekPlan, p: Progress, game: string): Progress {
  const mine = plan.weeks.flatMap((w) => w.steps.filter((s) => s.module === game).map((s) => s.id));
  return settle(plan, p, new Set([...finished(plan, p), ...mine]), (p.skipped ?? []).filter((g) => g !== game));
}

export function scoredWeeksDone(plan: WeekPlan, p: Progress): number {
  const scored = new Set(plan.weeks.filter((w) => !w.practice).map((w) => w.week));
  return p.completedWeeks.filter((w) => scored.has(w)).length;
}

export function resultsUnlocked(plan: WeekPlan, p: Progress): boolean {
  return scoredWeeksDone(plan, p) >= WEEKS_FOR_RESULTS;
}

/** Minutes for the steps still open in the current week (skipped games are not counted). */
export function minutesLeftThisWeek(plan: WeekPlan, p: Progress): number {
  const rows = plan.weeks[p.weekIndex] ? weekRows(plan, p)?.rows : null;
  return (rows ?? []).filter((r) => r.state === 'next' || r.state === 'later').length * plan.minutesPerStep;
}

export type StepState = 'done' | 'next' | 'later' | 'skipped';

/** Home's "This week" list (S-07): every step of the current week with its state. When nothing is next, the
 * last week, so Home still shows the games. */
export function weekRows(plan: WeekPlan, p: Progress): { week: Week; rows: { step: Step; state: StepState }[] } | null {
  const playing = plan.weeks[p.weekIndex];
  const week = playing ?? plan.weeks[plan.weeks.length - 1];
  if (!week) return null;
  const rows = week.steps.map((step, i) => {
    const state: StepState = finished(plan, p).has(step.id)
      ? 'done'
      : (p.skipped ?? []).includes(step.module)
        ? 'skipped'
        : playing && i === p.stepIndex
          ? 'next'
          : 'later';
    return { step, state };
  });
  return { week, rows };
}

/** Plan mistakes: unknown modules, duplicate step ids, weeks outside 0-4 or out of order. Empty when fine. */
export function planProblems(plan: WeekPlan, knownModules: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  let lastWeek = -1;
  for (const w of plan.weeks) {
    if (!Number.isInteger(w.week) || w.week < 0 || w.week > 4) out.push(`week ${w.week}: weeks are 0-4`);
    if (w.week <= lastWeek) out.push(`week ${w.week}: weeks must be in increasing order`);
    lastWeek = w.week;
    if (w.steps.length === 0) out.push(`week ${w.week}: no steps`);
    for (const s of w.steps) {
      if (ids.has(s.id)) out.push(`step ${s.id}: used twice`);
      ids.add(s.id);
      if (!knownModules.has(s.module)) out.push(`step ${s.id}: module '${s.module}' is not in the registry`);
    }
  }
  return out;
}
