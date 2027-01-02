import { type AbilityFamily, type AssessmentEvent, type ReactionValue, type Riasec, type ScoredWeek, type StoredEvent, type Week } from '../../assessment/types.ts';
import { validateEvent } from '../../assessment/events.ts';
import { nextLevel, pickPuzzle } from '../../assessment/abilities/staircase.ts';
import { type Puzzle } from '../../assessment/abilities/puzzleTypes.ts';
import { scoreInterests } from '../../assessment/scoring/riasec.ts';
import { scoreAbilities } from '../../assessment/scoring/abilities.ts';
import { recommend, type StudentContext } from '../../assessment/recommendations/engine.ts';
import { type Store } from '../../database/store.ts';
import { DEV_INTERVAL_MS, WEEK_INTERVAL_MS, availableAt, completeWeek, observeClock, startWeek, weekStatus, currentWeek, reachedWeek } from '../../services/scheduling.ts';
import { type Avatar } from '../avatar.ts';
import { CHOICE_SCENARIOS, PRACTICE_CHOICE } from '../content/choices.ts';
import { plannerForWeek } from '../content/planner.ts';
import { type BuildingId } from '../world/buildings.ts';
import { REWARD, SEASON_PROJECT, addGrant, addProgress, completeProject, fund } from '../progression/town.ts';
import { type Step, buildWeekPlan } from '../progression/sessionPlan.ts';
import { type ClassLink, KEYS, type SaveGame, type SaveKey, type Session, type Settings, fitSave, newSave } from './saveGame.ts';

export type Clock = () => number;
let counter = 0;
/** Rahyaab: random words from the platform's secure generator (no Math.random, CodeQL js/insecure-randomness);
 * where there is none (a bare test runner) a clock-and-counter hash, as in valley/services/session.ts: these ids
 * label a device and a session, they are not secrets. */
function words(n: number): Uint32Array {
  const a = new Uint32Array(n);
  const c = (globalThis as { crypto?: { getRandomValues?: (x: Uint32Array) => Uint32Array } }).crypto;
  if (typeof c?.getRandomValues === 'function') return c.getRandomValues(a);
  let h = (Date.now() ^ (++counter * 0x9e3779b1)) >>> 0;
  for (let i = 0; i < n; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    a[i] = (h ^ (h >>> 16)) >>> 0;
  }
  return a;
}
const hex = (n: number) => Array.from(words(n), (w) => w.toString(16).padStart(8, '0')).join('');
const randomId = () => {
  const h = hex(4);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const newId = (now: number) => `S-${now.toString(36)}-${(counter++).toString(36)}-${words(1)[0].toString(36)}`;

/**
 * The single owner of the save game. Every public method:
 *  1. computes the new state purely,
 *  2. validates any assessment events,
 *  3. writes state + events in ONE transaction,
 *  4. returns the new state.
 * If the app is killed at any point, the save is either fully before or fully after an action.
 */
export class GameEngine {
  private s: SaveGame;
  private store: Store;
  private clock: Clock;
  private devBuild: boolean;
  /** Rahyaab: the app's week loop decides when a week opens, so the game's own 7-day gap is 0 inside the app. */
  private weekGapMs: number | undefined;
  // Parameter properties written out so the engine runs under node --test (type stripping only).
  constructor(store: Store, clock: Clock = () => Date.now(), devBuild = false, idGen: () => string = randomId, weekGapMs?: number) {
    this.store = store;
    this.clock = clock;
    this.devBuild = devBuild;
    this.weekGapMs = weekGapMs;
    this.s = fitSave(Object.fromEntries(KEYS.map((k) => [k, store.getKV(k)])));
    const se = this.s.session;
    if (se) this.s.session = { ...se, stepIndex: Math.min(se.stepIndex, buildWeekPlan(se.week).length - 1) };
    if (!this.s.deviceId) this.save({ deviceId: idGen() });
    this.tickClock();
  }

  get state(): SaveGame { return this.s; }

  private interval() { if (this.weekGapMs !== undefined) return this.weekGapMs; return this.devBuild && this.s.settings.devFastWeeks ? DEV_INTERVAL_MS : WEEK_INTERVAL_MS; }

  private save(patch: Partial<SaveGame>, events: AssessmentEvent[] = [], measured = false) {
    for (const e of events) {
      const problems = validateEvent(e);
      if (problems.length) throw new Error(`invalid event ${e.itemId}: ${problems.join(', ')}`);
    }
    const next = { ...this.s, ...patch };
    const kv: Record<string, unknown> = {};
    for (const k of Object.keys(patch) as SaveKey[]) kv[k] = next[k];
    const sessionId = next.session?.sessionId ?? this.s.session?.sessionId ?? 'none';
    const recordedAt = new Date(this.clock()).toISOString();
    const stored: Omit<StoredEvent, 'seq'>[] = events.map((event) => ({ event, measured, sessionId, recordedAt }));
    this.store.commit(kv, stored);
    this.s = next;
    return this.s;
  }

  /** Safe "now" that never goes backwards. Persists the high-water mark. */
  now(): number { return this.tickClock(); }
  private tickClock(): number {
    const r = observeClock(this.s.schedule, this.clock());
    if (r.state !== this.s.schedule) this.save({ schedule: r.state });
    return r.now;
  }

  // ───────── onboarding & settings ─────────
  markIntroSeen() { return this.save({ introSeen: true }); }
  setAvatar(a: Avatar) { return this.save({ avatar: a }); }
  updateSettings(p: Partial<Settings>) {
    const settings = { ...this.s.settings, ...p };
    if (!this.devBuild) settings.devFastWeeks = false;
    const patch: Partial<SaveGame> = { settings };
    // Turning accessible mode ON mid-week makes the WHOLE current session unmeasured,
    // including events already saved. Turning it OFF never re-measures a session.
    const se = this.s.session;
    if (p.accessibleMode && se && se.measured && se.week > 0) {
      patch.session = { ...se, measured: false };
      patch.unmeasuredSessions = [...this.s.unmeasuredSessions, se.sessionId];
      patch.unmeasuredWeeks = [...this.s.unmeasuredWeeks, se.week];
    }
    return this.save(patch);
  }
  setStudent(c: StudentContext) { return this.save({ student: c }); }

  // ───────── class link & dashboard sync ─────────
  setLink(classCode: string, roll: number, className?: string) {
    if (!/^\d{6}$/.test(classCode)) throw new Error('class code must be 6 digits');
    if (!Number.isInteger(roll) || roll < 1 || roll > 9999) throw new Error('roll number must be 1–9999');
    const link: ClassLink = { classCode, roll, linkedAt: this.now(), className };
    // A new class means the server must receive the full history again.
    const changed = !this.s.link || this.s.link.classCode !== classCode || this.s.link.roll !== roll;
    return this.save({ link, joinAsked: true, sync: changed ? { ackSeq: 0, token: this.s.sync.token } : this.s.sync });
  }
  skipJoin() { return this.save({ joinAsked: true }); }
  unlink() { return this.save({ link: null, sync: { ackSeq: 0, token: this.s.sync.token } }); }
  recordSyncSuccess(ackSeq: number, token?: string, className?: string) {
    const link = this.s.link && className ? { ...this.s.link, className } : this.s.link;
    return this.save({ link, sync: { ackSeq: Math.max(this.s.sync.ackSeq, ackSeq), lastSentAt: this.clock(), token: token ?? this.s.sync.token } });
  }
  recordSyncError(message: string) { return this.save({ sync: { ...this.s.sync, lastError: message } }); }

  // ───────── weeks ─────────
  weekStatus(w: Week) { return weekStatus(this.s.schedule, w, this.now(), this.interval()); }
  currentWeek() { return currentWeek(this.s.schedule); }
  reachedWeek(): Week { return reachedWeek(this.s.schedule); }
  unlockTime(w: Week) { return availableAt(this.s.schedule, w, this.interval()); }

  startOrResume(week: Week): Session {
    if (this.s.session && this.s.session.week === week) return this.s.session;
    if (this.s.session) throw new Error('another week is in progress');
    const now = this.now();
    const schedule = startWeek(this.s.schedule, week, now, this.interval());
    const measured = week > 0 && !this.s.settings.accessibleMode;
    const session: Session = { week, sessionId: newId(now), stepIndex: 0, measured, ranked: null };
    const unmeasuredWeeks = week > 0 && !measured ? [...this.s.unmeasuredWeeks, week] : this.s.unmeasuredWeeks;
    this.save({ schedule, session, unmeasuredWeeks });
    return session;
  }

  plan(): Step[] { return this.s.session ? buildWeekPlan(this.s.session.week) : []; }
  currentStep(): Step | null { return this.s.session ? this.plan()[this.s.session.stepIndex] ?? null : null; }

  /** The story line on screen, so a resumed scene opens on the same line (FR-117). */
  showLine(line: number) {
    const se = this.requireSession();
    return this.save({ session: { ...se, stepState: { ...se.stepState, line } } });
  }

  advance() {
    const se = this.requireSession();
    return this.save({ session: { ...se, stepIndex: Math.min(se.stepIndex + 1, this.plan().length - 1), stepState: {} } });
  }

  private requireSession(): Session {
    if (!this.s.session) throw new Error('no session');
    return this.s.session;
  }

  // ───────── interests ─────────
  /** Player picked one side of a forced choice. Both sides get identical rewards. */
  recordChoice(scenarioId: string, presented: [Riasec, Riasec], chosen: Riasec) {
    const se = this.requireSession();
    if (se.stepState?.chosen) return this.s; // already recorded for this step (e.g. app was restarted)
    const practice = scenarioId === PRACTICE_CHOICE.id;
    const sc = practice ? PRACTICE_CHOICE : CHOICE_SCENARIOS.find((c) => c.id === scenarioId);
    if (!sc) throw new Error(`unknown scenario ${scenarioId}`);
    const opt = sc.options.find((o) => o.category === chosen)!;
    let town = addProgress(this.s.town, sc.building, REWARD.choice.progress).town;
    town = addGrant(town, REWARD.choice.grant);
    const history = [...this.s.history, { week: se.week, kind: 'choice' as const, label: opt.title }];
    const events: AssessmentEvent[] = practice ? [] : [{ type: 'choice_made', itemId: scenarioId, week: se.week, presented, chosen }];
    return this.save({ town, history, session: { ...se, stepState: { ...se.stepState, chosen } } }, events, se.measured);
  }

  commitPlan(ranked: Riasec[]) {
    const se = this.requireSession();
    if (se.ranked) return this.s;
    const set = plannerForWeek(se.week as ScoredWeek);
    const offered = set.activities.map((a) => a.category);
    return this.save(
      { session: { ...se, ranked } },
      [{ type: 'plan_committed', itemId: set.id, week: se.week, offered, ranked }],
      se.measured,
    );
  }

  completePlanned(rank: 0 | 1 | 2) {
    const se = this.requireSession();
    const set = plannerForWeek(se.week as ScoredWeek);
    const cat = se.ranked?.[rank];
    const act = set.activities.find((a) => a.category === cat);
    if (!act) throw new Error('planned activity missing');
    if (se.stepState?.done) return this.s;
    let town = addProgress(this.s.town, act.building, REWARD.planned.progress).town;
    town = addGrant(town, REWARD.planned.grant);
    return this.save({ town, history: [...this.s.history, { week: se.week, kind: 'planned', label: act.title }], session: { ...se, stepState: { ...se.stepState, done: true } } });
  }

  /** Optional. Skipping a reaction records nothing. */
  recordReaction(itemId: string, category: Riasec, value: ReactionValue) {
    const se = this.requireSession();
    if (se.week === 0 || se.stepState?.reacted) return this.s;
    return this.save({ session: { ...se, stepState: { ...se.stepState, reacted: true } } }, [{ type: 'reaction', itemId, week: se.week, category, value }], se.measured);
  }

  // ───────── abilities ─────────
  nextPuzzle(family: AbilityFamily): Puzzle | null {
    const st = this.s.stairs[family];
    return pickPuzzle(family, st.level, new Set(st.seen));
  }

  recordPuzzle(p: Puzzle, firstAttemptCorrect: boolean, solved: boolean, attempts: number) {
    const se = this.requireSession();
    if (se.stepState?.done) return this.s;
    const doneSession = { ...se, stepState: { ...se.stepState, done: true } };
    const town = addGrant(this.s.town, REWARD.puzzle.grant);
    if (p.practice) return this.save({ town, session: doneSession, history: [...this.s.history, { week: se.week, kind: 'puzzle', label: p.id }] });
    const st = this.s.stairs[p.family];
    const stairs = { ...this.s.stairs, [p.family]: { level: nextLevel(p.level, firstAttemptCorrect), seen: [...st.seen, p.id] } };
    const history = [...this.s.history, { week: se.week, kind: 'puzzle' as const, label: p.id }];
    return this.save(
      { town, stairs, history, session: doneSession },
      [{ type: 'task_result', itemId: p.id, week: se.week, family: p.family, level: p.level, firstAttemptCorrect, solved, attempts }],
      se.measured,
    );
  }

  // ───────── town ─────────
  fundBuilding(id: BuildingId) {
    const r = fund(this.s.town, id, this.reachedWeek());
    if (!r.ok) return { state: this.s, stagedUp: false, ok: false };
    const state = this.save({ town: r.town, history: [...this.s.history, { week: this.reachedWeek(), kind: 'fund', label: id }] });
    return { state, stagedUp: r.stagedUp, ok: true };
  }

  finishSeasonProject() {
    const se = this.requireSession();
    const id = SEASON_PROJECT[se.week];
    return this.save({ town: completeProject(this.s.town, id), history: [...this.s.history, { week: se.week, kind: 'build', label: id }] });
  }

  completeSession() {
    const se = this.requireSession();
    const schedule = completeWeek(this.s.schedule, se.week, this.now());
    return this.save({ schedule, session: null });
  }

  // ───────── results ─────────
  /** All stored events, with sessions later switched to accessible mode marked not measured. */
  events(): StoredEvent[] {
    const off = new Set(this.s.unmeasuredSessions);
    return this.store.listEvents().map((e) => (off.has(e.sessionId) ? { ...e, measured: false } : e));
  }
  interestProfile() { return scoreInterests(this.events()); }
  abilityProfile() { return scoreAbilities(this.events()); }
  recommendation() {
    if (!this.s.student) return null;
    return recommend(this.interestProfile(), this.abilityProfile(), this.s.student);
  }
  isFinished() { return this.s.schedule.completedAt[4] !== undefined; }
  measuredWeeks(): number { return [1, 2, 3, 4].filter((w) => this.s.schedule.completedAt[w as Week] !== undefined && !this.s.unmeasuredWeeks.includes(w as Week)).length; }

  resetAll() {
    this.store.reset();
    this.s = newSave();
  }
}

