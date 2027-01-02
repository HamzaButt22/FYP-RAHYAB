// The student's phone for the class journey: the same HTTP calls the app makes (joinApi.ts, gameApi.ts,
// run.ts, resultsApi.ts), without the app's screens. And the messages a parent would get, read from the
// worker's log: the local stack runs with MAIL_TRANSPORT=log, so nothing is really sent.
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';

import { seed } from './support';

export const GAMES = { 'valley-explorer': 9, 'apna-mela': 35, 'naya-shehar': 118 } as const;
export type GameId = keyof typeof GAMES;
const TYPES = 'RIASEC';

export function uuid7(): string {
  const b = randomBytes(16);
  b.writeUIntBE(Date.now(), 0, 6);
  b[6] = 0x70 | (b[6] & 0x0f);
  b[8] = 0x80 | (b[8] & 0x3f);
  return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export type Answer = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export class Phone {
  private token = '';
  id = '';

  async call(method: string, path: string, body?: unknown): Promise<Answer> {
    const r = await fetch(`${seed().api}/v1${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        ...(path === '/events:batch' ? { 'Idempotency-Key': randomUUID() } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  }

  async join(class_code: string, name: string, roll_number: string): Promise<Answer> {
    const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const device = { device_tier: 'low', os_major: 13, app_version: '0.1.0', public_key: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
    const r = await this.call('POST', '/auth/student/join', { class_code, name, roll_number, grade: 9, birth_year: 2011, birth_month: 5, lang: 'en', device });
    if (r.status === 201) [this.token, this.id] = [r.body.access_token, r.body.student_id];
    return r;
  }

  progress(...games: [GameId, number, string, (string | null)?][]): Promise<Answer> {
    return this.call('PUT', '/me/games', {
      games: games.map(([game_id, done_units, status, attempt]) => ({ game_id, status, done_units, total_units: GAMES[game_id], attempt_from: attempt ?? null })),
    });
  }

  /** Four weeks of one game: every pair once a week, picking the type that comes first in `prefer`. */
  async play(game: GameId, prefer: string): Promise<void> {
    const pairs = [...TYPES].flatMap((a, i) => [...TYPES.slice(i + 1)].map((b) => [a, b]));
    for (let week = 1; week <= 4; week += 1) {
      const ids = { session_id: uuid7(), run_id: uuid7() };
      const picks = pairs.map(([a, b]) => ({ pair: `${a}-${b}`, picked: prefer.indexOf(a) < prefer.indexOf(b) ? a : b, side: 'left' }));
      const events: [string, unknown][] = [['run_start', { module: game, contract: '2.3.0' }], ...picks.map((p): [string, unknown] => ['choice_made', p])];
      if (game === 'naya-shehar') events.push(['week_complete', { week }]);
      const r = await this.call('POST', '/events:batch', {
        events: events.map(([event_type, data], seq) => ({
          ...ids, seq, week, event_type, data,
          event_id: uuid7(), schema_version: '3.0.0', story_version: `${game}@1.0.0`, content_version: seed().pack,
          monotonic_ms: seq * 10, wall_clock_utc_min: `${new Date().toISOString().slice(0, 16)}Z`, input_type: 'touch', a11y_mode: false, practice: false,
        })),
      });
      if (r.status !== 200 || r.body.rejected?.length) throw new Error(`upload answered ${r.status}: ${JSON.stringify(r.body)}`);
    }
  }
}

// The worker's container: the local stack's by default (python tools/dev.py up).
const WORKER = process.env.E2E_WORKER_CONTAINER ?? 'rahyaab-dev-jobs-1';

function workerLog(): string {
  const r = spawnSync('docker', ['logs', '--since', '10m', WORKER], { encoding: 'utf-8' });
  if (r.status !== 0) throw new Error(`cannot read the log of ${WORKER}: ${r.stderr}`);
  return r.stdout + r.stderr; // Python logs to stderr
}

/** Every link or code written to the worker's log so far, newest last. */
export function messages(kind: 'consent' | 'report' | 'code'): string[] {
  const pattern = { consent: /https?:\/\/\S+\/c\/[\w-]+/g, report: /https?:\/\/\S+\/p\/[\w-]+/g, code: /(?<=Your code: )\d{6}\b/g }[kind];
  return workerLog().match(pattern) ?? [];
}

/** Waits for a new message of this kind and returns it. */
export async function nextMessage(kind: 'consent' | 'report' | 'code', before: number): Promise<string> {
  for (let i = 0; i < 60; i += 1) {
    const all = messages(kind);
    if (all.length > before) return all[all.length - 1];
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`no ${kind} message in the worker's log after 30 seconds`);
}
