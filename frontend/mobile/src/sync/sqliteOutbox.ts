// The outbox on the phone: an encrypted SQLite database (ADR-0010). SQLCipher encrypts the whole file
// (app.json: expo-sqlite useSQLCipher). Its 256-bit key comes from Android's SecureRandom (the device-key
// module) and is kept in expo-secure-store, which the Android Keystore protects. Writes are synchronous
// and fully synced to disk, so an event is safe before `emit` returns (FR-35).

import * as SecureStore from 'expo-secure-store';
import { deleteDatabaseSync, openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import { randomHex } from '../../modules/device-key';
import type { Envelope } from '../game/run';
import { isUnreadableFile, parseOrNull } from './safe';
import {
  GIVE_UP_DEFERRED_MS,
  KEEP_REJECTED_MS,
  type OutboxState,
  type OutboxStore,
} from './outbox';

const FILE = 'outbox.db';
const KEY_NAME = 'outbox.key';
// 2: the kv table (week progress and modules' saved state, FR-15); 3: outbox.student_id (shared phones, FR-07)
const SCHEMA_VERSION = 3;

type Row = { payload: string };

export class SqliteOutbox implements OutboxStore {
  private readonly db: SQLiteDatabase;
  /** The profile playing now (FR-07). Events are written for it and only its events are sent, with its own
   * token: on a shared phone one student's answers never go up under another's sign-in. */
  private owner: string | null = null;

  constructor(db: SQLiteDatabase) {
    this.db = db;
  }

  /** Who is playing now (null: nobody, so nothing is sent). Events queued before shared phones (no owner)
   * belong to the one student who was signed in then, the first owner set. */
  setOwner(studentId: string | null): void {
    this.owner = studentId;
    if (studentId) this.db.runSync('UPDATE outbox SET student_id = ? WHERE student_id IS NULL', studentId);
  }

  /** Signing out (FR-07): this profile's events go, sent or not. */
  deleteFor(studentId: string): void {
    this.db.runSync('DELETE FROM outbox WHERE student_id = ?', studentId);
  }

  add(event: Envelope, now: number): void {
    this.db.runSync(
      'INSERT OR IGNORE INTO outbox (event_id, run_id, seq, payload, state, queued_at, student_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      event.event_id,
      event.run_id,
      event.seq,
      JSON.stringify(event),
      'queued',
      now,
      this.owner
    );
  }

  queued(limit: number): Envelope[] {
    return this.db
      .getAllSync<Row>(
        "SELECT payload FROM outbox WHERE state = 'queued' AND student_id = ? ORDER BY queued_at, seq LIMIT ?",
        this.owner,
        limit
      )
      .map((r) => parseOrNull<Envelope>(r.payload))
      .filter((e) => e !== null);
  }

  markAcked(ids: string[], now: number): void {
    this.settle(ids.map((id) => ({ id, reason: null })), 'acked', now);
  }

  markRejected(rejected: { id: string; reason: string }[], now: number): void {
    this.settle(rejected, 'rejected', now);
  }

  markDeferred(deferred: { id: string; reason: string }[], now: number): void {
    this.db.withTransactionSync(() => {
      for (const { id, reason } of deferred) {
        this.db.runSync(
          "UPDATE outbox SET deferred_since = coalesce(deferred_since, ?), reason = ? WHERE event_id = ? AND state = 'queued'",
          now,
          reason,
          id
        );
      }
    });
  }

  tidy(now: number): void {
    this.db.withTransactionSync(() => {
      this.db.runSync(
        "UPDATE outbox SET state = 'expired', settled_at = ? WHERE state = 'queued' AND deferred_since IS NOT NULL AND deferred_since < ?",
        now,
        now - GIVE_UP_DEFERRED_MS
      );
      this.db.runSync("DELETE FROM outbox WHERE state = 'acked'");
      this.db.runSync(
        "DELETE FROM outbox WHERE state IN ('rejected', 'expired') AND settled_at < ?",
        now - KEEP_REJECTED_MS
      );
    });
  }

  /** `studentId`: another profile on the phone whose family has not agreed yet (FR-05); default who plays now. */
  dropQueuedBefore(before: number, studentId: string | null = this.owner): number {
    return this.db.runSync(
      "DELETE FROM outbox WHERE state = 'queued' AND queued_at < ? AND student_id = ?",
      before,
      studentId
    ).changes;
  }

  counts(): Record<OutboxState, number> {
    const out: Record<OutboxState, number> = { queued: 0, acked: 0, rejected: 0, expired: 0 };
    for (const r of this.db.getAllSync<{ state: OutboxState; n: number }>(
      'SELECT state, count(*) AS n FROM outbox WHERE student_id = ? GROUP BY state',
      this.owner
    )) {
      out[r.state] = r.n;
    }
    return out;
  }

  private settle(rows: { id: string; reason: string | null }[], state: OutboxState, now: number): void {
    this.db.withTransactionSync(() => {
      for (const { id, reason } of rows) {
        this.db.runSync(
          "UPDATE outbox SET state = ?, reason = ?, settled_at = ? WHERE event_id = ? AND state = 'queued'",
          state,
          reason,
          now,
          id
        );
      }
    });
  }
}

/** Small values kept with the outbox, encrypted the same way: week progress and modules' saved state. */
export class SqliteKv {
  private readonly db: SQLiteDatabase;

  constructor(db: SQLiteDatabase) {
    this.db = db;
  }

  get<T>(key: string): T | null {
    const row = this.db.getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
    return parseOrNull<T>(row?.value);
  }

  set(key: string, value: unknown): void {
    this.db.runSync(
      'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key,
      JSON.stringify(value)
    );
  }

  deletePrefix(prefix: string): void {
    this.db.runSync("DELETE FROM kv WHERE substr(key, 1, length(?)) = ?", prefix, prefix);
  }

  /** Every key that starts with `prefix`, in order (the full games keep many small records). */
  keys(prefix: string): string[] {
    return this.db
      .getAllSync<{ key: string }>(
        'SELECT key FROM kv WHERE substr(key, 1, length(?)) = ? ORDER BY key',
        prefix,
        prefix
      )
      .map((r) => r.key);
  }

  remove(key: string): void {
    this.db.runSync('DELETE FROM kv WHERE key = ?', key);
  }

  /** Writes all pairs together or none of them: a game saves an answer and its place in one step. */
  setMany(entries: readonly (readonly [string, unknown])[]): void {
    this.db.withTransactionSync(() => {
      for (const [key, value] of entries) this.set(key, value);
    });
  }
}

async function databaseKey(): Promise<{ key: string; fresh: boolean }> {
  const saved = await SecureStore.getItemAsync(KEY_NAME);
  if (saved && /^[0-9a-f]{64}$/.test(saved)) return { key: saved, fresh: false };
  const key = randomHex(32);
  await SecureStore.setItemAsync(KEY_NAME, key);
  return { key, fresh: true };
}

function open(key: string): SQLiteDatabase {
  const db = openDatabaseSync(FILE);
  try {
    db.execSync(`PRAGMA key = "x'${key}'"`); // a raw 256-bit key; `key` is checked to be 64 hex characters
    db.execSync('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    db.getFirstSync('SELECT count(*) FROM sqlite_master'); // fails here if the key does not open the file
    return db;
  } catch (error) {
    try {
      db.closeSync(); // an open file can be neither deleted nor tried again
    } catch {
      // it never opened
    }
    throw error;
  }
}

/** Opens (or creates) the encrypted local database: the outbox and the kv table. Throws when the phone cannot
 * open it right now (runtime.ts tries again on the next call). */
export async function openLocal(): Promise<{ outbox: SqliteOutbox; kv: SqliteKv }> {
  const { key, fresh } = await databaseKey();
  let db: SQLiteDatabase;
  try {
    db = open(key);
  } catch (error) {
    // Only when the old file can never be read (its key is gone, or it is damaged) is it replaced. A busy or
    // full phone is not a reason to delete the student's answers.
    if (!fresh && !isUnreadableFile(error)) throw error;
    try {
      deleteDatabaseSync(FILE);
    } catch {
      // nothing to delete
    }
    db = open(key);
  }
  const version = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (version < 1) {
    db.execSync(`
      CREATE TABLE IF NOT EXISTS outbox (
        event_id        TEXT PRIMARY KEY,
        run_id          TEXT NOT NULL,
        seq             INTEGER NOT NULL,
        payload         TEXT NOT NULL,
        state           TEXT NOT NULL CHECK (state IN ('queued', 'acked', 'rejected', 'expired')),
        queued_at       INTEGER NOT NULL,
        deferred_since  INTEGER,
        reason          TEXT,
        settled_at      INTEGER
      );
      CREATE INDEX IF NOT EXISTS outbox_queue ON outbox (state, queued_at, seq);
    `);
  }
  if (version < 2) {
    db.execSync('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
  }
  // The column may already be there if an earlier upgrade stopped before saving the version (seen on a dev
  // reload): adding it twice would stop the app from opening its database at all.
  const hasOwner = db.getAllSync<{ name: string }>('PRAGMA table_info(outbox)').some((c) => c.name === 'student_id');
  if (version < 3 && !hasOwner) {
    db.execSync('ALTER TABLE outbox ADD COLUMN student_id TEXT;');
  }
  db.execSync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  return { outbox: new SqliteOutbox(db), kv: new SqliteKv(db) };
}
