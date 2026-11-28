/**
 * Storage abstraction. The game never talks to a database directly; it talks to this interface.
 *
 * In the Rahyaab app the host passes a store on top of the app's own encrypted database (SQLCipher,
 * ADR-0010): see src/game/localStore.ts. The original AsyncStorage store was removed because it is not
 * encrypted, and the ethics plan requires encryption at rest for minors' data.
 */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  /** must apply all pairs together (one transaction) where the platform allows */
  multiSet(pairs: [string, string][]): Promise<void>;
  multiGet(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
  multiRemove(keys: readonly string[]): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}

/** In-memory store for tests and the demo host. Optional failure injection simulates a full disk. */
export class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  failWrites = false;
  async getItem(k: string) { return this.data.get(k) ?? null; }
  async multiSet(pairs: [string, string][]) {
    if (this.failWrites) throw new Error('simulated storage failure');
    for (const [k, v] of pairs) this.data.set(k, v);
  }
  async multiGet(keys: readonly string[]) { return keys.map((k) => [k, this.data.get(k) ?? null] as const); }
  async multiRemove(keys: readonly string[]) { for (const k of keys) this.data.delete(k); }
  async getAllKeys() { return [...this.data.keys()]; }
}
