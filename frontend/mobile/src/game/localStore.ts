// Local storage for the two full games (src/game/valley and src/game/mela). They keep many small records
// (their own place, every answer for the summary, saved settings) and each was written for a string
// key-value store. This file gives them one on top of the app's encrypted local database (ADR-0010, the kv
// table), with a prefix per game and per student, so:
//   - everything the games keep is encrypted at rest like the outbox (the games' own default, AsyncStorage,
//     is not), and
//   - students who share a phone never see each other's place or answers.
// Pure TypeScript: tested with `pnpm test` against an in-memory kv.

import type { Store } from './shehar/database/store.ts';
import type { StoredEvent } from './shehar/assessment/types.ts';

/** What the app's encrypted kv (sync/sqliteOutbox.ts SqliteKv) offers. */
export interface LocalKv {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
  keys(prefix: string): string[];
  remove(key: string): void;
  /** All pairs together or none of them. */
  setMany(entries: readonly (readonly [string, unknown])[]): void;
}

/** The string store both games expect (Valley Explorer's KeyValueStore; Apna Mela uses the first three). */
export interface StringStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  multiSet(pairs: [string, string][]): Promise<void>;
  multiGet(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
  multiRemove(keys: readonly string[]): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}

/**
 * A short code for one student on this phone: stable, different for different students, and not the id.
 * The contract hands it to a module as GameContext.scope so the module can prefix its storage keys without
 * ever knowing who the student is (cyrb53, a fast 53-bit string hash; this is a namespace, not a secret).
 */
export function scopeFor(studentId: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < studentId.length; i++) {
    const ch = studentId.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return `s${n.toString(16).padStart(14, '0')}`;
}

/** The game's own prefix for one student: `valley:s1a2b…:`. Everything a game keeps lives under it. */
export function gamePrefix(game: 'valley' | 'mela' | 'shehar', scope: string | undefined): string {
  return `${game}:${scope && /^[A-Za-z0-9_-]{1,40}$/.test(scope) ? scope : 'default'}:`;
}

/** A string store under `prefix`. Keys the game sees never include the prefix. */
export function stringStore(kv: LocalKv, prefix: string): StringStore {
  const read = (key: string): string | null => {
    const value = kv.get<unknown>(prefix + key);
    return typeof value === 'string' ? value : null;
  };
  return {
    getItem: async (key) => read(key),
    setItem: async (key, value) => kv.set(prefix + key, value),
    removeItem: async (key) => kv.remove(prefix + key),
    multiSet: async (pairs) => kv.setMany(pairs.map(([key, value]) => [prefix + key, value] as const)),
    multiGet: async (keys) => keys.map((key) => [key, read(key)] as const),
    multiRemove: async (keys) => {
      for (const key of keys) kv.remove(prefix + key);
    },
    getAllKeys: async () => kv.keys(prefix).map((k) => k.slice(prefix.length)),
  };
}

/**
 * Naya Shehar's storage port (shehar/database/store.ts) on the encrypted kv, under `prefix`. Its save keys and
 * its event log live there; `onEvents` gets each committed batch of events (after the write), which the module
 * turns into app events. The game writes its save and its events together (kv.setMany: all or nothing).
 */
export function sheharStore(kv: LocalKv, prefix: string, onEvents: (events: StoredEvent[]) => void): Store {
  const LOG = '_events';
  const log = (): StoredEvent[] => kv.get<StoredEvent[]>(prefix + LOG) ?? [];
  return {
    getKV: <T,>(key: string) => kv.get<T>(prefix + key),
    commit: (patch, events = []) => {
      const before = log();
      const added = events.map((e, i) => ({ ...e, seq: (before.at(-1)?.seq ?? 0) + i + 1 }));
      const entries: [string, unknown][] = Object.entries(patch).map(([k, v]) => [prefix + k, v]);
      if (added.length) entries.push([prefix + LOG, [...before, ...added]]);
      kv.setMany(entries);
      if (!added.length) return;
      try {
        onEvents(added);
      } catch (error) {
        // The save is already written: failing here would make the game think it was not, and ask again.
        console.error('event hand-over failed', error);
      }
    },
    listEvents: () => log(),
    schemaVersion: () => 2,
    reset: () => {
      for (const key of kv.keys(prefix)) kv.remove(key);
    },
  };
}
