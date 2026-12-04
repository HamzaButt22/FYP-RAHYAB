/// <reference types="node" />
// Run with `pnpm test`. The development-only demo player: real runs through the plan, valid events, real item ids.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import type { GameModule } from './contract.ts';
import { DEMO_PREFERENCE, demoEvents, playDemo, seeded, sheharPuzzles } from './demoPlayer.ts';
import { GAME_PLAN } from './gamePlan.ts';
import { MemorySink, MemoryStore, createRun, type Envelope } from './run.ts';
import { resultsUnlocked, startProgress, type Progress } from './weekLoop.ts';
import { addChoice, choiceFromEvent, emptyJournal, scoreInterests, topTypes } from '../diary/journal.ts';

const MODULE_IDS = ['ink-story', 'valley-explorer', 'apna-mela', 'naya-shehar'];
const stub = (id: string): GameModule => ({ id, version: '1.0.0', title: id }) as unknown as GameModule;

function play(studentId: string, from: Progress = startProgress(GAME_PLAN)) {
  const sink = new MemorySink();
  const saved: Progress[] = [];
  let clock = 1_000;
  const outcome = playDemo(GAME_PLAN, from, studentId, {
    findModule: (id) => (MODULE_IDS.includes(id) ? stub(id) : undefined),
    makeRun: (module, week, step) =>
      createRun({
        module,
        context: { week: week.week, practice: week.practice, a11yMode: false, reducedMotion: false, params: step.params, scope: 'x' },
        sessionId: 's',
        contentVersion: 'dev-2026.11.0',
        sink,
        store: new MemoryStore(),
        saveKey: step.id,
        strict: true, // any contract mistake throws here
        monotonic: () => (clock += 250),
        wallClock: () => Date.UTC(2026, 11, 4),
      }),
    save: (p) => saved.push(p),
  });
  return { outcome, events: sink.events, saved };
}

const seedItems = new Set(
  [...readFileSync(new URL('../../../../database/seed/dev_seed.sql', import.meta.url), 'utf8').matchAll(/\('([A-Za-z0-9_.:-]+)', '(?:choice|task_item|planner_option|reaction)'/g)].map((m) => m[1]),
);

test('plays the whole plan as real runs, a week_complete per week, and opens the results', () => {
  const { outcome, events, saved } = play('student-a');
  const steps = GAME_PLAN.weeks.reduce((n, w) => n + w.steps.length, 0);
  assert.equal(outcome.steps, steps);
  assert.deepEqual(outcome.weeks, [0, 1, 2, 3, 4]);
  assert.equal(saved.length, steps, 'the place is saved after every step');
  assert.ok(resultsUnlocked(GAME_PLAN, outcome.progress));
  assert.equal(events.filter((e) => e.event_type === 'run_start').length, steps);
  assert.deepEqual(events.filter((e) => e.event_type === 'week_complete').map((e) => e.week), [0, 1, 2, 3, 4]);
  // each run's events are numbered from 0 without gaps (the server rejects anything else)
  const byRun = new Map<string, Envelope[]>();
  for (const e of events) byRun.set(e.run_id, [...(byRun.get(e.run_id) ?? []), e]);
  for (const list of byRun.values()) assert.deepEqual(list.map((e) => e.seq), list.map((_, i) => i));
});

test('every choice is scored play with an item the development content pack knows', () => {
  const { events } = play('student-b');
  const choices = events.filter((e) => e.event_type === 'choice_made');
  assert.ok(choices.length >= 30, `${choices.length} choices`);
  for (const e of choices) {
    assert.equal(e.practice, false, 'the practice week sends no choices');
    assert.ok(e.item_id && seedItems.has(e.item_id), `${e.item_id} is not in dev_seed.sql`);
  }
  const shehar = choices.filter((e) => e.item_id?.startsWith('shehar_FC-'));
  assert.equal(shehar.length, 30, "Naya Shehar's 30 forced choices");
  const pairCounts = new Map<string, number>();
  for (const e of shehar) pairCounts.set(String(e.data?.pair), (pairCounts.get(String(e.data?.pair)) ?? 0) + 1);
  assert.equal(pairCounts.size, 15);
  assert.ok([...pairCounts.values()].every((n) => n === 2), 'every pair twice');
});

test('the choices lean the way the demo preference says, and the journal reads them', () => {
  const { events } = play('student-c');
  let journal = emptyJournal();
  for (const e of events) {
    const c = choiceFromEvent(e);
    if (c) journal = addChoice(journal, c);
  }
  const top = topTypes(scoreInterests(journal.choices));
  assert.equal(top[0], DEMO_PREFERENCE[0]);
  assert.ok(DEMO_PREFERENCE.slice(0, 3).includes(top[1]));
});

test('the same student always gets the same play; a resumed plan only plays what is left', () => {
  const strip = (es: Envelope[]) => es.map((e) => [e.event_type, e.item_id, JSON.stringify(e.data)]);
  assert.deepEqual(strip(play('same').events), strip(play('same').events));
  const midway: Progress = { planId: GAME_PLAN.id, weekIndex: 3, stepIndex: 1, completedWeeks: [0, 1, 2] };
  const rest = play('same', midway);
  assert.deepEqual(rest.outcome.weeks, [3, 4]);
  assert.equal(rest.events.filter((e) => e.event_type === 'run_start').length, 2 + 3);
});

test('practice steps send nothing; an unknown module stops the demo', () => {
  assert.deepEqual(demoEvents('x', GAME_PLAN.weeks[0], GAME_PLAN.weeks[0].steps[0]), []);
  assert.throws(() =>
    playDemo({ id: 'p', minutesPerStep: 1, weeks: [{ week: 1, practice: false, steps: [{ id: 'a', module: 'nope' }] }] }, startProgress(GAME_PLAN), 'x', {
      findModule: () => undefined,
      makeRun: () => {
        throw new Error('not reached');
      },
      save: () => undefined,
    }),
  );
  const r = seeded('k');
  assert.ok(r() >= 0 && r() < 1);
});

test("Naya Shehar's puzzles: 2 per family a week, the game's staircase, registered items, first attempts", () => {
  const { events } = play('student-d');
  const puzzles = events.filter((e) => e.event_type === 'task_result');
  assert.equal(puzzles.length, 6 * 2 * 4, 'six families, two a week, four weeks');
  const ids = puzzles.map((e) => e.item_id);
  assert.equal(new Set(ids).size, ids.length, 'no puzzle twice');
  for (const e of puzzles) {
    assert.ok(e.item_id && seedItems.has(e.item_id), `${e.item_id} is not in dev_seed.sql`);
    const level = Number(e.data?.level);
    const n = Number(e.item_id?.slice(-2));
    assert.equal(Math.ceil(n / 4), level, 'the item is from the level it says');
    assert.equal(e.practice, false);
  }
  const num = puzzles.filter((e) => e.data?.family === 'NUM');
  assert.equal(num[0].data?.level, 2, 'the staircase starts at level 2');
  for (let i = 1; i < num.length; i++) {
    const step = Number(num[i].data?.level) - Number(num[i - 1].data?.level);
    assert.ok(Math.abs(step) <= 2, 'the staircase moves one level, or one more when a level is used up');
  }
  assert.deepEqual(sheharPuzzles('student-d', 3), sheharPuzzles('student-d', 3), 'the same every time');
});
