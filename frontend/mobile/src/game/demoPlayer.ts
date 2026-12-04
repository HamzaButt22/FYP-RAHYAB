// Development builds only: plays the rest of the week plan for the signed-in student, so the FYP-1 demo can show
// a student who has finished all four weeks without playing them live (game lab -> "Demo: play four weeks").
//
// It is synthetic play, not a shortcut: every step is a real run (run.ts) with the step's real module id and
// version, its events go to the same sink as real play (the encrypted outbox and the student's journal), the
// place is saved after each step and week_complete is sent after each week, exactly as play.tsx does. The
// server then stores the events, scores them and builds the paths as it would for any student; nothing about
// the result is decided here. The choices and Naya Shehar's puzzles use the games' real item ids (the
// development content pack); the choices follow one invented preference with a little noise and the puzzles
// one invented ability profile, decided by the student id, so the same student always gets the same play. Pure TypeScript: tested with `pnpm test`.

import { TASK_FAMILIES, type GameEvent, type GameModule, type JsonObject, type TaskFamily } from './contract.ts';
import { RIASEC_ORDER, pairsFromPick, type RiasecCode } from './picks.ts';
import type { Run } from './run.ts';
import { advance, currentStep, type Progress, type Step, type Week, type WeekPlan } from './weekLoop.ts';

/** The invented preference the demo player follows (first = liked most), and how often it picks against it. */
export const DEMO_PREFERENCE: readonly RiasecCode[] = ['I', 'S', 'R', 'A', 'E', 'C'];
export const DEMO_NOISE = 0.12;
/** How often the demo student gets each puzzle family right on the first try (invented). */
export const DEMO_ABILITY: Readonly<Record<TaskFamily, number>> = { NUM: 0.8, LOG: 0.75, PLN: 0.7, VRB: 0.7, SPA: 0.55, ABS: 0.55 };

const VALLEY_ITEMS: Record<number, string> = { 1: 'valley_caravan', 2: 'valley_workshop', 3: 'valley_park_task', 4: 'valley_park_role' };
const MELA_DAYS: Record<number, number> = { 1: 1, 2: 2, 3: 1, 4: 1 }; // gamePlan untilDay 1, 3, 4, 5
/** Naya Shehar's 30 forced choices (every pair twice) split over the weeks, as its items FC-W1-01... are. */
const SHEHAR_COUNTS: Record<number, number> = { 1: 8, 2: 7, 3: 8, 4: 7 };

/** A small seeded random generator (mulberry32), so the demo is the same every time for a student. */
export function seeded(seed: string): () => number {
  let a = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 0x01000193) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sample<T>(items: readonly T[], n: number, rand: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

function picker(rand: () => number) {
  return (offered: readonly RiasecCode[]): RiasecCode =>
    rand() < DEMO_NOISE
      ? offered[Math.floor(rand() * offered.length)]
      : [...offered].sort((a, b) => DEMO_PREFERENCE.indexOf(a) - DEMO_PREFERENCE.indexOf(b))[0];
}

/** The student's 30 Naya Shehar pairs in a fixed order, so a week played later still gets its own pairs. */
function sheharSchedule(studentId: string): string[] {
  const pairs: string[] = [];
  RIASEC_ORDER.forEach((a, i) => RIASEC_ORDER.slice(i + 1).forEach((b) => pairs.push(`${a}-${b}`)));
  return sample([...pairs, ...pairs], 30, seeded(`${studentId}:shehar`));
}

/** Naya Shehar's puzzles: 2 per family per week (sessionPlan PUZZLES_PER_FAMILY_PER_WEEK), 16 per family. */
const PUZZLES_PER_WEEK = 2;
const ITEMS_PER_LEVEL = 4;

/** The next unseen item at the target level, else the nearest level (staircase.ts pickPuzzle's order). */
function nextItem(target: number, used: ReadonlySet<number>): number {
  for (const level of [target, target + 1, target - 1, target + 2, target - 2, target + 3, target - 3]) {
    if (level < 1 || level > 4) continue;
    for (let i = 1; i <= ITEMS_PER_LEVEL; i++) {
      const n = (level - 1) * ITEMS_PER_LEVEL + i;
      if (!used.has(n)) return n;
    }
  }
  return 0;
}

/**
 * Naya Shehar's puzzles for one week, as its bridge sends them (task_result, one per puzzle, `correct` = the
 * first attempt). Each family follows the game's staircase (start at level 2, one up after a right answer,
 * one down after a wrong one), replayed from week 1 so a week played later gets the same puzzles.
 */
export function sheharPuzzles(studentId: string, week: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (const family of TASK_FAMILIES) {
    const rand = seeded(`${studentId}:puzzle:${family}`);
    const used = new Set<number>();
    let target = 2;
    for (let w = 1; w <= week; w++) {
      for (let k = 0; k < PUZZLES_PER_WEEK; k++) {
        const n = nextItem(target, used);
        if (!n) continue; // every item used (never with 8 puzzles of 16)
        used.add(n);
        const level = Math.ceil(n / ITEMS_PER_LEVEL); // the level actually shown, as the game records it
        const correct = rand() < DEMO_ABILITY[family];
        if (w === week) {
          const itemId = `shehar_${family}-${String(n).padStart(2, '0')}`;
          out.push({ type: 'task_result', itemId, data: { family, correct, solved: true, attempt: correct ? 1 : 2, level, week } });
        }
        target = Math.max(1, Math.min(4, level + (correct ? 1 : -1)));
      }
    }
  }
  return out;
}

function choice(itemId: string, data: JsonObject): GameEvent {
  return { type: 'choice_made', itemId, data };
}

/** The events one step sends: none in the practice week, the module's forced choices otherwise. */
export function demoEvents(studentId: string, week: Week, step: Step): GameEvent[] {
  if (week.practice) return [];
  const w = week.week;
  const rand = seeded(`${studentId}:${step.id}`);
  const pick = picker(rand);
  const many = (itemId: string, extra: JsonObject): GameEvent[] => {
    const offered = sample(RIASEC_ORDER, 3, rand);
    return pairsFromPick(pick(offered), offered).map((p) => choice(itemId, { pair: p.pair, picked: p.picked, ...extra }));
  };
  switch (step.module) {
    case 'valley-explorer':
      return VALLEY_ITEMS[w] ? many(VALLEY_ITEMS[w], {}) : [];
    case 'apna-mela': {
      const out: GameEvent[] = [];
      for (let day = 0; day < (MELA_DAYS[w] ?? 0); day++) {
        out.push(...many('mela_stall', { day: w + day }), ...many('mela_what', { day: w + day }));
      }
      return out;
    }
    case 'naya-shehar': {
      const schedule = sheharSchedule(studentId);
      let start = 0;
      for (let k = 1; k < w; k++) start += SHEHAR_COUNTS[k] ?? 0;
      const choices = schedule.slice(start, start + (SHEHAR_COUNTS[w] ?? 0)).map((pair, k) => {
        const [a, b] = pair.split('-') as [RiasecCode, RiasecCode];
        const picked = pick(rand() < 0.5 ? [a, b] : [b, a]);
        return choice(`shehar_FC-W${w}-${String(k + 1).padStart(2, '0')}`, { pair, picked, week: w });
      });
      return [...choices, ...sheharPuzzles(studentId, w)];
    }
    default:
      return [];
  }
}

export interface DemoRunner {
  /** Makes the real run for this step (play.tsx's createRun options, with the outbox and journal sink). */
  makeRun(module: GameModule, week: Week, step: Step): Run;
  findModule(id: string): GameModule | undefined;
  /** Called after every finished step, like play.tsx's saveProgress. */
  save(progress: Progress): void;
}

export interface DemoOutcome {
  progress: Progress;
  steps: number;
  events: number;
  weeks: number[];
}

/** Plays every step left in the plan, from where the student is. Throws if the plan names an unknown module. */
export function playDemo(plan: WeekPlan, from: Progress, studentId: string, runner: DemoRunner): DemoOutcome {
  let progress = from;
  let steps = 0;
  let events = 0;
  const weeks: number[] = [];
  for (let here = currentStep(plan, progress); here; here = currentStep(plan, progress)) {
    const module = runner.findModule(here.step.module);
    if (!module) throw new Error(`the plan names '${here.step.module}', which this build does not have`);
    const run = runner.makeRun(module, here.week, here.step);
    run.start();
    for (const e of demoEvents(studentId, here.week, here.step)) {
      run.host.emit(e);
      events++;
    }
    run.host.finish({ completed: true });
    const next = advance(plan, progress);
    if (next.weekDone) {
      run.recordWeekComplete();
      weeks.push(next.weekDone.week);
    }
    progress = next.progress;
    runner.save(progress);
    steps++;
  }
  return { progress, steps, events, weeks };
}
