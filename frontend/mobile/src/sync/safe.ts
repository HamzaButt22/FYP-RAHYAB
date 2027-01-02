// Small guards for the phone's storage, pure so `pnpm test` can check them (safe.test.ts).

/** A saved value, or null when it is damaged: one bad record never stops the app (it counts as not saved). */
export function parseOrNull<T>(raw: string | null | undefined): T | null {
  if (raw === null || raw === undefined) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Opens something once and shares it; after a failure the next call tries again instead of failing for ever. */
export function openOnce<T>(open: () => Promise<T>): () => Promise<T> {
  let opened: Promise<T> | null = null;
  return () => {
    if (opened) return opened;
    const attempt = open();
    opened = attempt;
    attempt.catch(() => {
      if (opened === attempt) opened = null;
    });
    return attempt;
  };
}

/** SQLite says the file itself cannot be read (SQLITE_NOTADB 26, also a wrong key; SQLITE_CORRUPT 11). Anything
 * else, such as a full or busy phone, can pass, and then the student's answers in the file must be kept. */
export function isUnreadableFile(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${String(error.cause ?? '')}` : String(error);
  return /not a database|disk image is malformed|\bcode (26|11)\b/i.test(text);
}
