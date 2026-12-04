// Where the journal (journal.ts) lives: the encrypted local database's kv table, one record per student,
// so shared phones keep each student's diary apart. It never leaves the phone; the server keeps its own
// copy of the choices through the event upload.

import type { EventSink } from '../game/run.ts';
import { addChoice, choiceFromEvent, emptyJournal, readJournal, type Journal } from './journal.ts';

type Kv = {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
};

const keyFor = (studentId: string) => `journal:${studentId}`;

export function loadJournal(kv: Kv, studentId: string): Journal {
  if (!studentId) return emptyJournal();
  return readJournal(kv.get<unknown>(keyFor(studentId)));
}

/**
 * Passes every event on to `sink` (the outbox) and also writes each scored forced choice to the student's
 * journal. The journal is read once and kept here while the step plays. A failed journal write never stops
 * the game or the outbox: the diary is a nicety, the events are the record.
 */
export function journalingSink(sink: EventSink, kv: Kv, studentId: string): EventSink {
  let journal: Journal | null = null;
  return {
    add(event) {
      sink.add(event);
      if (!studentId) return;
      try {
        const choice = choiceFromEvent(event);
        if (!choice) return;
        journal = addChoice(journal ?? loadJournal(kv, studentId), choice);
        kv.set(keyFor(studentId), journal);
      } catch {
        // keep playing; the diary shows what it has
      }
    },
  };
}
