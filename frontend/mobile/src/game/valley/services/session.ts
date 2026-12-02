/**
 * GameSession — the boundary between game screens and everything below them.
 * Screens call `session.commit({ events, actions })`; they never touch storage or the network.
 *
 * Guarantees
 *  - Events get a strictly increasing `seq` in call order, even when commits overlap.
 *  - Each commit persists its events together with the updated journey checkpoint (one multiSet).
 *  - The active-time clock excludes time while paused/backgrounded.
 *  - A session is resumed only for the same pseudonymous student and only if not finished.
 */
import { isoWithOffset, makeEvent, validateEvent, type AssessmentEvent, type EventSpec } from '../contract/events.ts';
import { initialJourney, journeyReducer, type JourneyAction, type JourneyState } from '../core/progress.ts';
import { buildOutput, type AssessmentOutput } from '../core/summary.ts';
import type { RahYaabHostAdapter } from '../adapter.ts';
import { EventStore, type SessionMeta } from './eventStore.ts';
import { SyncWorker, type SyncStatus } from './sync.ts';

export type { EventSpec };

export class ConsentRequiredError extends Error {}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CryptoLike = { getRandomValues?: (a: Uint32Array) => Uint32Array; randomUUID?: () => string };
const cryptoOf = (): CryptoLike | undefined => (globalThis as { crypto?: CryptoLike }).crypto;

let fallbackCounter = 0;
/** Fills 4 words: from the platform's secure generator, or (only where there is none, e.g. a bare test runner)
 * from the clock and a counter, which is enough for a puzzle order and a session label, neither being a secret. */
function words(): Uint32Array {
  const a = new Uint32Array(4);
  const c = cryptoOf();
  if (typeof c?.getRandomValues === 'function') return c.getRandomValues(a);
  let h = (Date.now() ^ (++fallbackCounter * 0x9e3779b1)) >>> 0;
  for (let i = 0; i < a.length; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    a[i] = (h ^ (h >>> 16)) >>> 0;
  }
  return a;
}

/** A 31-bit seed for the puzzles' random order (the top bit is dropped with a mask, which keeps it uniform). */
function randomSeed(): number {
  return words()[0] & 0x7fffffff;
}

export function defaultId(): string {
  // The app passes its own id maker (adapter.newId); this is for tests and the standalone demo.
  const w = cryptoOf()?.randomUUID?.();
  if (typeof w === 'string' && UUID_RE.test(w)) return w;
  const hex = Array.from(words(), (n) => n.toString(16).padStart(8, '0')).join('');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export class GameSession {
  journey: JourneyState;
  meta: SessionMeta;
  readonly sync: SyncWorker;
  storageError: string | null = null;
  private queue: Promise<void> = Promise.resolve();
  private resumedAt: number | null = null;
  private listeners = new Set<() => void>();
  private now: () => number;
  private newId: () => string;

  private adapter: RahYaabHostAdapter;
  readonly store: EventStore;

  private constructor(adapter: RahYaabHostAdapter, store: EventStore, journey: JourneyState, meta: SessionMeta, onSync?: (s: SyncStatus) => void) {
    this.adapter = adapter;
    this.store = store;
    this.journey = journey;
    this.meta = meta;
    this.now = adapter.now ?? Date.now;
    this.newId = adapter.newId ?? defaultId;
    this.sync = new SyncWorker(store, adapter.eventSink, meta.sessionId, { onStatus: onSync });
  }

  /** Open the student's unfinished session or start a new one. */
  static async open(adapter: RahYaabHostAdapter, opts: { forceNew?: boolean; onSync?: (s: SyncStatus) => void } = {}): Promise<{ session: GameSession; resumed: boolean }> {
    if (!adapter.consentGranted) throw new ConsentRequiredError('Consent/assent has not been confirmed by RahYaab.');
    if (!adapter.studentId) throw new Error('studentId is required');
    const store = new EventStore(adapter.storage);
    const newId = adapter.newId ?? defaultId;
    const activeId = opts.forceNew ? null : await store.activeSessionId();
    if (activeId) {
      const [meta, journey] = await Promise.all([store.loadMeta(activeId), store.loadJourney(activeId)]);
      if (meta && journey && meta.studentId === adapter.studentId && !journey.finished) {
        const s = new GameSession(adapter, store, journey, meta, opts.onSync);
        s.resumeClock();
        await s.commit({ events: [{ level: 'journey', type: 'SESSION_RESUMED', data: { level_index: journey.currentIndex, active_level: journey.activeLevel } }] });
        void s.sync.flush();
        return { session: s, resumed: true };
      }
    }
    const sessionId = newId();
    const seed = randomSeed();
    const startedAt = isoWithOffset(new Date((adapter.now ?? Date.now)()));
    const s = new GameSession(adapter, store, initialJourney(sessionId, seed, startedAt), { sessionId, studentId: adapter.studentId, nextSeq: 0, activeMs: 0 }, opts.onSync);
    s.resumeClock();
    await s.commit({ events: [{ level: 'journey', type: 'SESSION_START', data: { seed, journey_levels: 8 } }] });
    return { session: s, resumed: false };
  }

  get sessionId() { return this.meta.sessionId; }
  get seed() { return this.journey.seed; }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private notify() { this.listeners.forEach((f) => f()); }

  // ---- pause-safe clock ------------------------------------------------------------------------
  activeMs(): number {
    return this.meta.activeMs + (this.resumedAt === null ? 0 : this.now() - this.resumedAt);
  }
  private resumeClock() { if (this.resumedAt === null) this.resumedAt = this.now(); }
  private pauseClock() {
    if (this.resumedAt !== null) { this.meta = { ...this.meta, activeMs: this.meta.activeMs + (this.now() - this.resumedAt) }; this.resumedAt = null; }
  }

  /** App went to background / screen locked. Persists the clock and flushes the outbox. */
  async pause(reason: string) {
    if (this.resumedAt === null) return;
    const level = this.journey.activeLevel ?? 'journey';
    await this.commit({ events: [{ level, type: 'GAME_PAUSED', data: { reason } }] });
    this.pauseClock();
    await this.commit({});
    void this.sync.flush();
  }

  async resume(reason: string) {
    if (this.resumedAt !== null) return;
    this.resumeClock();
    await this.commit({ events: [{ level: this.journey.activeLevel ?? 'journey', type: 'GAME_RESUMED', data: { reason } }] });
  }

  // ---- the single write path ------------------------------------------------------------------
  /**
   * Apply journey actions and persist events + checkpoint together. Returns when durable.
   * Invalid events are rejected loudly in development and dropped (with a console error) otherwise,
   * so a coding mistake cannot silently corrupt the evidence.
   */
  commit(input: { events?: EventSpec[]; actions?: JourneyAction[] }): Promise<void> {
    for (const a of input.actions ?? []) this.journey = journeyReducer(this.journey, a);
    const deps = { studentId: this.meta.studentId, sessionId: this.meta.sessionId, newId: this.newId,
      nowIso: () => isoWithOffset(new Date(this.now())), context: { language: this.adapter.language, mode: this.adapter.mode, app_version: this.adapter.appVersion } };
    const built: AssessmentEvent[] = [];
    for (const spec of input.events ?? []) {
      const e = makeEvent(deps, this.meta.nextSeq, this.activeMs(), spec.level, spec.type, spec.data, spec.opportunity ?? null);
      const v = validateEvent(e);
      if (!v.ok) {
        const msg = `Invalid event ${spec.type}: ${v.errors.join('; ')}`;
        if (process.env.NODE_ENV !== 'production') throw new Error(msg);
        console.error(msg);
        continue;
      }
      this.meta = { ...this.meta, nextSeq: this.meta.nextSeq + 1 };
      built.push(e);
      // Rahyaab app: hand the event on at once, so it reaches the app's encrypted outbox before the game moves
      // on and always while the app's run is still open. A failure here must never stop the child's game.
      try { this.adapter.onEvent?.(e); } catch (err) { console.error('event hand-over failed', err); }
    }
    const journey = this.journey;
    const meta = { ...this.meta, activeMs: this.activeMs() };
    this.notify();
    this.queue = this.queue.then(async () => {
      try {
        await this.store.commit(meta, journey, built);
        this.storageError = null;
      } catch {
        // one retry, then surface the problem to the UI (progress cannot be guaranteed)
        try { await this.store.commit(meta, journey, built); this.storageError = null; }
        catch (err2) { this.storageError = String((err2 as Error).message ?? err2); this.notify(); }
      }
      if (built.length) this.sync.schedule();
    });
    return this.queue;
  }

  /** Called after the reflection screen: computes results from the local log and hands them to RahYaab. */
  async finish(): Promise<AssessmentOutput> {
    await this.commit({ events: [{ level: 'journey', type: 'SESSION_END', data: { active_ms: this.activeMs() } }], actions: [{ type: 'FINISH' }] });
    const output = buildOutput(await this.store.loadEvents(this.sessionId));
    await this.adapter.onComplete(output);
    await this.sync.flush();
    return output;
  }

  /** Remove local copies once everything is uploaded. Returns false (and keeps data) if events are pending. */
  async purgeIfDelivered(): Promise<boolean> {
    if ((await this.store.countUnsent(this.sessionId)) > 0) return false;
    this.sync.stop();
    await this.store.purge(this.sessionId);
    return true;
  }

  async events() { await this.queue; return this.store.loadEvents(this.sessionId); }
}
