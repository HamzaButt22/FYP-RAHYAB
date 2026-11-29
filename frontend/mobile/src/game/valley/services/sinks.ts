/**
 * Where events go after the game's own local log. The game depends only on the EventSink interface.
 *
 * In the Rahyaab app the sink never uploads anything: every event reaches the app's encrypted outbox at once
 * through RahYaabHostAdapter.onEvent (see src/game/modules/valleyExplorer.tsx), and the sink only confirms the
 * game's own copy so it can be removed when the journey ends. The original PrototypeBackendSink (a direct
 * HTTP upload to the prototype's Flask backend) was removed: nothing may leave the phone except through the
 * app's outbox, which holds the family's consent and the upload rules (ADR-0010).
 *
 * Contract: send() must be idempotent per event_id.
 */
import type { AssessmentEvent } from '../contract/events.ts';

export class SinkError extends Error {
  retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.retryable = retryable;
  }
}

export interface EventSink {
  send(events: AssessmentEvent[]): Promise<void>;
}

export class MemoryEventSink implements EventSink {
  received = new Map<string, AssessmentEvent>();
  calls = 0;
  /** number of upcoming calls that should fail with a retryable error */
  failNext = 0;
  async send(events: AssessmentEvent[]) {
    this.calls++;
    if (this.failNext > 0) { this.failNext--; throw new SinkError('simulated network failure', true); }
    for (const e of events) this.received.set(e.event_id, e);
  }
}
