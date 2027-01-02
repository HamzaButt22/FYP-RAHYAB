/// <reference types="node" />
// Run with `pnpm test`. Progress, resume, restart and skip of the three games (FR-117 to FR-119).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { journalingSink, loadJournal } from '../diary/store.ts';
import { stateFromProblem } from '../results/format.ts';
import { loadAnswers, puzzleSink } from '../results/local.ts';
import { reports, restart, restore, type ServerGames } from './gameActions.ts';
import { GAME_PLAN } from './gamePlan.ts';
import { stringStore, sheharStore, type LocalKv } from './localStore.ts';
import { Saves } from './mela/logic/storage.ts';
import { Session } from './mela/logic/session.ts';
import { content } from './mela/logic/content.ts';
import type { Envelope } from './run.ts';
import { GAME_IDS, TOTAL_UNITS, allCompleted, gameState, gameStates, overallPercent, savePrefix, type GameId } from './status.ts';
import { initialJourney } from './valley/core/progress.ts';
import { JOURNEY } from './valley/core/journey.ts';
import { EventStore } from './valley/services/eventStore.ts';
import { GameEngine } from './shehar/game/engine/GameEngine.ts';
import {
  advance, currentStep, fitProgress, gamesClosed, resultsUnlocked, skipGame, startProgress, unskipGame, weekRows, type Progress,
} from './weekLoop.ts';

const S = 'student-1';
const PLAN = GAME_PLAN;

/** An in-memory copy of the app's encrypted kv: values are copied in and out, as JSON text is on the phone. */
function memoryKv(): LocalKv & { all(): string } {
  const m = new Map<string, string>();
  return {
    get: <T,>(k: string) => (m.has(k) ? (JSON.parse(m.get(k)!) as T) : null),
    set: (k, v) => void m.set(k, JSON.stringify(v)),
    keys: (p) => [...m.keys()].filter((k) => k.startsWith(p)),
    remove: (k) => void m.delete(k),
    setMany: (es) => es.forEach(([k, v]) => m.set(k, JSON.stringify(v))),
    all: () => JSON.stringify([...m.entries()].sort()),
  };
}

const playAll = (p: Progress, game?: string): Progress => {
  for (let here = currentStep(PLAN, p, game); here; here = currentStep(PLAN, p, game)) p = advance(PLAN, p, here.step.id).progress;
  return p;
};

async function valleyStops(kv: LocalKv, n: number, reflection = false, student = S) {
  const store = new EventStore(stringStore(kv, savePrefix('valley-explorer', student)));
  const j = initialJourney('sess', 1, '2027-01-01T00:00:00Z');
  await store.commit({ sessionId: 'sess', studentId: 'x', nextSeq: 1, activeMs: 0 },
    { ...j, completed: JOURNEY.slice(0, n).map((l) => l.id), reflectionDone: reflection }, []);
}

test('TC-PROG-11 Valley Explorer counts its finished stops and the reflection, from its own save', async () => {
  const kv = memoryKv();
  const p = startProgress(PLAN);
  assert.equal(JOURNEY.length + 1, TOTAL_UNITS['valley-explorer'], 'the total matches the game');
  assert.deepEqual(gameState(kv, S, PLAN, p, 'valley-explorer'),
    { id: 'valley-explorer', status: 'not_started', done: 0, total: 9, percent: 0, begun: false });
  await valleyStops(kv, 3);
  const g = gameState(kv, S, PLAN, p, 'valley-explorer');
  assert.deepEqual([g.status, g.done, g.percent], ['in_progress', 3, 33]);
});

test('TC-PROG-12 Apna Mela counts real visits and answers, played through its own rules', async () => {
  const kv = memoryKv();
  const p = startProgress(PLAN);
  const saves = new Saves(stringStore(kv, savePrefix('apna-mela', S)));
  await saves.init();
  const s = new Session(content, saves);
  s.newGame(0, '', false);
  s.storyDone();
  s.morningDone();
  s.chooseStall(s.availableStalls()[0]);
  s.arrive();
  for (let step = s.currentStep(); step; step = s.currentStep()) {
    const [kind, id] = step;
    if (kind === 'what') s.recordWhat(id, [], content.whatById[id].options[0].key);
    else if (kind === 'loved') s.recordLoved(id, 3);
    else s.recordHow(id, 'H', 'H');
  }
  await new Promise((r) => setTimeout(r, 5)); // the game writes its save in the background
  const g = gameState(kv, S, PLAN, p, 'apna-mela');
  assert.equal(g.done, s.profile!.board.length + s.riasec!.what.length);
  assert.ok(g.done >= 2 && g.status === 'in_progress');
  const cards = Object.values(content.schedule).flat(2).filter((x) => (x as [string, string])[0] === 'what').length;
  assert.equal(cards + 15, TOTAL_UNITS['apna-mela'], 'the total matches the game: every card and 3 visits on 5 days');
});

test('TC-PROG-13 Naya Shehar counts the steps of its scored weeks; the practice week counts nothing', () => {
  const kv = memoryKv();
  const p = startProgress(PLAN);
  const engine = new GameEngine(sheharStore(kv, savePrefix('naya-shehar', S), () => undefined), () => 1_800_000_000_000, false, undefined, 0);
  engine.startOrResume(0);
  engine.advance();
  assert.equal(gameState(kv, S, PLAN, p, 'naya-shehar').done, 0);
  kv.set(`${savePrefix('naya-shehar', S)}schedule`, { completedAt: { 0: 1, 1: 2 } });
  kv.set(`${savePrefix('naya-shehar', S)}session`, { week: 2, stepIndex: 10 });
  const g = gameState(kv, S, PLAN, p, 'naya-shehar');
  assert.equal(TOTAL_UNITS['naya-shehar'], 118);
  assert.deepEqual([g.done, g.percent], [40, 33]);
});

test('TC-PROG-14 a finished game is always 100%, an unfinished one 99% at most', async () => {
  const kv = memoryKv();
  let p = startProgress(PLAN);
  await valleyStops(kv, 8, true);
  assert.equal(gameState(kv, S, PLAN, p, 'valley-explorer').percent, 88, 'the save says all, the plan does not yet');
  p = playAll(p, 'valley-explorer');
  assert.deepEqual([gameState(kv, S, PLAN, p, 'valley-explorer').percent, gameState(kv, S, PLAN, p, 'valley-explorer').status], [100, 'completed']);
  assert.equal(overallPercent(gameStates(kv, S, PLAN, p)), 33);
  assert.equal(overallPercent(gameStates(kv, S, PLAN, playAll(p))), 100);
});

test("TC-PROG-15 two students on one phone never see each other's progress", async () => {
  const kv = memoryKv();
  await valleyStops(kv, 5, false, 'student-2');
  assert.equal(gameState(kv, S, PLAN, startProgress(PLAN), 'valley-explorer').done, 0);
  assert.equal(gameState(kv, 'student-2', PLAN, startProgress(PLAN), 'valley-explorer').done, 5);
});

const event = (module: string, event_type: string, item_id: string, data: Record<string, unknown>) =>
  ({ event_type, item_id, data, week: 1, practice: false, a11y_mode: false, story_version: `${module}@1.0.0` }) as unknown as Envelope;

test('TC-PROG-16 restart clears one game only: its save, steps, choices and puzzles; the rest is untouched', async () => {
  const kv = memoryKv();
  await valleyStops(kv, 3);
  kv.set(`${savePrefix('apna-mela', S)}apna_mela.v1.profile`, JSON.stringify({ board: [1, 2] }));
  const sink = journalingSink(puzzleSink({ add: () => undefined }, kv, S), kv, S);
  sink.add(event('valley-explorer', 'choice_made', 'valley_workshop', { pair: 'R-S', picked: 'R' }));
  sink.add(event('apna-mela', 'choice_made', 'mela_what', { pair: 'R-I', picked: 'I' }));
  sink.add(event('valley-explorer', 'task_result', 'valley_mr1', { family: 'SPA', correct: true, attempt: 1 }));
  sink.add(event('naya-shehar', 'task_result', 'shehar_NUM-01', { family: 'NUM', correct: true, attempt: 1 }));
  let p = startProgress(PLAN);
  for (const id of ['w0s1', 'w0s2', 'w1s1', 'w1s2']) p = advance(PLAN, p, id).progress;
  kv.set(`module:${S}:w1s1`, 1);
  kv.set(`module:${S}:w1s2`, 2);

  const next = restart(kv, S, PLAN, p, 'valley-explorer', Date.UTC(2027, 0, 1));
  assert.deepEqual(gameState(kv, S, PLAN, next, 'valley-explorer').status, 'not_started');
  assert.equal(gameState(kv, S, PLAN, next, 'apna-mela').done, 2, 'the other game keeps its save');
  assert.deepEqual(next.doneSteps, ['w0s1', 'w0s2', 'w1s2']);
  assert.equal(currentStep(PLAN, next)?.step.id, 'w1s1', 'it starts from the beginning');
  assert.deepEqual(loadJournal(kv, S).choices.map((c) => c.module), ['apna-mela']);
  assert.deepEqual(loadAnswers(kv, S).map((a) => a.item_id), ['shehar_NUM-01']);
  assert.equal(kv.get(`module:${S}:w1s1`), null);
  assert.equal(kv.get(`module:${S}:w1s2`), 2);
  assert.match(next.attempts!['valley-explorer'], /^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  assert.deepEqual(kv.get<Progress>(`progress:${S}`), next, 'saved at once');
});

test('TC-PROG-17 skip moves to the next game, keeps the progress and never counts as completed', () => {
  let p = advance(PLAN, advance(PLAN, startProgress(PLAN)).progress).progress; // practice done
  p = advance(PLAN, p, 'w1s1').progress;
  p = skipGame(PLAN, p, 'valley-explorer');
  assert.equal(currentStep(PLAN, p)?.step.id, 'w1s2');
  assert.ok(p.doneSteps!.includes('w1s1'));
  const end = playAll(p);
  assert.equal(currentStep(PLAN, end), null, 'nothing is left in order');
  assert.equal(resultsUnlocked(PLAN, end), false);
  const states = gameStates(memoryKv(), S, PLAN, end);
  assert.deepEqual(states.map((g) => g.status), ['skipped', 'completed', 'completed']);
  assert.equal(allCompleted(states), false);
  const back = unskipGame(PLAN, end, 'valley-explorer');
  assert.equal(currentStep(PLAN, back)?.step.id, 'w2s1', 'resumes where it was left');
  assert.ok(resultsUnlocked(PLAN, playAll(back)));
});

test('TC-PROG-18 a finished game cannot be skipped; every game skipped leaves nothing to play', () => {
  const done = playAll(startProgress(PLAN), 'apna-mela');
  assert.deepEqual(skipGame(PLAN, done, 'apna-mela').skipped, []);
  let p = advance(PLAN, startProgress(PLAN), 'w0s1').progress;
  for (const g of GAME_IDS) p = skipGame(PLAN, p, g);
  assert.equal(currentStep(PLAN, p), null);
  assert.deepEqual(weekRows(PLAN, p)?.rows.map((r) => r.state), ['skipped', 'skipped', 'skipped']);
});

test('TC-PROG-24 once every game is finished or skipped, what is left is shown, even with the practice story unplayed', () => {
  let p = playAll(startProgress(PLAN), 'apna-mela');
  p = skipGame(PLAN, p, 'valley-explorer');
  assert.equal(gamesClosed(PLAN, p, GAME_IDS), false);
  p = skipGame(PLAN, p, 'naya-shehar');
  assert.equal(currentStep(PLAN, p)?.step.id, 'w0s1', 'the practice story is still open');
  assert.equal(gamesClosed(PLAN, p, GAME_IDS), true);
  assert.equal(gamesClosed(PLAN, unskipGame(PLAN, p, 'naya-shehar'), GAME_IDS), false);
});

test('TC-PROG-25 Naya Shehar opens a story scene on the line it was left on, after the app is closed', () => {
  const kv = memoryKv();
  const open = () =>
    new GameEngine(sheharStore(kv, savePrefix('naya-shehar', S), () => undefined), () => 1_800_000_000_000, false, undefined, 0);
  const engine = open();
  engine.startOrResume(0);
  engine.showLine(4);
  const again = open();
  again.startOrResume(0);
  assert.equal(again.state.session?.stepState?.line, 4);
  again.advance();
  assert.equal(again.state.session?.stepState?.line, undefined, 'the next scene begins at its first line');
});

test('TC-PROG-27 every Valley Explorer page outside the top bar has the Home and menu buttons', () => {
  for (const page of ['game/AvatarCreator', 'game/Journal', 'screens/LevelIntro', 'screens/Reflection']) {
    const source = readFileSync(new URL(`./valley/${page}.tsx`, import.meta.url), 'utf8');
    assert.match(source, /<HostButtons \/>/, page);
  }
});

test('TC-PROG-26 Apna Mela opens a story scene on the line it was left on; another scene begins at its first line', async () => {
  const kv = memoryKv();
  const open = async () => {
    const saves = new Saves(stringStore(kv, savePrefix('apna-mela', S)));
    await saves.init();
    return new Session(content, saves);
  };
  const s = await open();
  assert.equal(s.sceneLine('story', 4), 0, 'no game yet');
  s.newGame(0, '', false);
  s.showLine('story', 2);
  await new Promise((r) => setTimeout(r, 5)); // the game writes its save in the background
  const again = await open();
  assert.ok(again.load());
  assert.equal(again.sceneLine('story', 4), 2);
  assert.equal(again.sceneLine('story', 2), 1, 'never past the last line');
  assert.equal(again.sceneLine('1:Good morning', 6), 0);
  again.showLine('story', null);
  assert.equal(again.sceneLine('story', 4), 0);
});

test('TC-PROG-19 a chosen game plays its own next step; the week is recorded once all its games are done', () => {
  let p = advance(PLAN, advance(PLAN, startProgress(PLAN)).progress).progress;
  assert.equal(currentStep(PLAN, p, 'naya-shehar')?.step.id, 'w1s3');
  assert.equal(advance(PLAN, p, 'w1s3').weekDone, null);
  p = advance(PLAN, p, 'w1s3').progress;
  p = advance(PLAN, p, 'w1s2').progress;
  assert.equal(currentStep(PLAN, p)?.isLast, true);
  assert.equal(advance(PLAN, p, 'w1s1').weekDone?.week, 1);
});

test('TC-PROG-20 progress from the app before this update keeps every finished step', () => {
  const old: Progress = { planId: 'rahyaab-games-2026.11.0', weekIndex: 2, stepIndex: 1, completedWeeks: [0, 1] };
  const p = fitProgress(PLAN, old);
  assert.deepEqual(p.doneSteps, ['w0s1', 'w0s2', 'w1s1', 'w1s2', 'w1s3', 'w2s1']);
  assert.deepEqual([p.weekIndex, p.stepIndex, p.completedWeeks], [2, 1, [0, 1]]);
});

const server = (over: Partial<Record<GameId, string>>): ServerGames => ({
  recorded: true, eligible: false,
  games: GAME_IDS.map((id) => ({ game_id: id, status: over[id] ?? 'not_started', percent: 0, evidence_received: false })),
});

test('TC-PROG-21 on a new phone finished games come back; an unfinished one begins as a new attempt', () => {
  const p = restore(PLAN, { ...startProgress(PLAN), since: Date.UTC(2027, 0, 2) }, server({ 'apna-mela': 'completed', 'naya-shehar': 'in_progress' }));
  const kv = memoryKv();
  assert.deepEqual(gameStates(kv, S, PLAN, p).map((g) => g.status), ['not_started', 'completed', 'not_started']);
  assert.deepEqual(Object.keys(p.attempts ?? {}), ['naya-shehar']);
  assert.equal(p.restored, true);
  const sent = reports(kv, S, PLAN, p);
  assert.deepEqual(sent[1], { game_id: 'apna-mela', status: 'completed', done_units: 35, total_units: 35 });
  assert.equal(sent[2].attempt_from, p.attempts!['naya-shehar']);
});

test('TC-PROG-22 the server saying "not completed" is shown as that, never as a result', () => {
  assert.deepEqual(stateFromProblem(409, 'games_incomplete', 'skipped', ['skipped']), { kind: 'games_incomplete', waiting: false });
  assert.deepEqual(stateFromProblem(409, 'games_incomplete', 'waiting_for_upload', ['waiting_for_upload']), { kind: 'games_incomplete', waiting: true });
  assert.deepEqual(stateFromProblem(409, 'games_incomplete', 'skipped', ['skipped', 'waiting_for_upload']), { kind: 'games_incomplete', waiting: false });
  const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', import.meta.url), 'utf8')) as { games: { incomplete: string } };
  assert.equal(en.games.incomplete, 'Your activities are not completed yet. Complete the remaining games to receive your recommendation.');
});
