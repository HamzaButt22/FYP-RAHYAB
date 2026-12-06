// Value moments (FR-92, design/game/frameworks/work_values.json): before the last game of each scored week the
// host asks that week's dilemmas (play.tsx, modules/valueMoment.tsx). Picks go out as `value_choice` events
// and are kept on this phone for the offline result. A value is named only when it was picked every time it
// was offered, as words, never part of the fit (backend/scoring/src/rahyaab_scoring/values.py). Pure apart
// from the kv store; tested with `pnpm test` (values.test.ts).

import type { EventSink } from './run.ts';

export interface Dilemma {
  id: string;
  week: number;
  a: string;
  b: string;
  a_text: string;
  b_text: string;
}

export interface WorkValuesData {
  values: { id: string }[];
  dilemmas: Dilemma[];
}

type Kv = {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
};

/** dilemma id -> the value picked */
export type ValuePicks = Record<string, string>;

const MAX_SHOWN = 2;
const keyFor = (studentId: string) => `values:${studentId}`;

export function pendingDilemmas(data: WorkValuesData, week: number, picks: ValuePicks): Dilemma[] {
  return data.dilemmas.filter((d) => d.week === week && !(d.id in picks));
}

export function loadValuePicks(kv: Kv, studentId: string): ValuePicks {
  const raw = studentId ? kv.get<ValuePicks>(keyFor(studentId)) : null;
  return raw && typeof raw === 'object' ? raw : {};
}

/** Passes every event on and keeps this student's scored value picks (the last pick per dilemma wins). */
export function valueSink(sink: EventSink, kv: Kv, studentId: string): EventSink {
  return {
    add(event) {
      sink.add(event);
      const { dilemma_id, picked } = event.data ?? {};
      if (event.event_type !== 'value_choice' || event.practice || !studentId) return;
      if (typeof dilemma_id !== 'string' || typeof picked !== 'string') return;
      try {
        kv.set(keyFor(studentId), { ...loadValuePicks(kv, studentId), [dilemma_id]: picked });
      } catch {
        // keep playing; the server result does not depend on this copy
      }
    },
  };
}

export function chosenValues(picks: ValuePicks, data: WorkValuesData): string[] {
  const offered = new Map<string, number>();
  const won = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const d of data.dilemmas) {
    const picked = picks[d.id];
    if (picked !== d.a && picked !== d.b) continue;
    bump(offered, d.a);
    bump(offered, d.b);
    bump(won, picked);
  }
  return data.values
    .map((v) => v.id)
    .filter((id) => (offered.get(id) ?? 0) >= 2 && won.get(id) === offered.get(id))
    .slice(0, MAX_SHOWN);
}
