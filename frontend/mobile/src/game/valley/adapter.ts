/**
 * The ONLY surface between Valley Explorer and the Rahyaab app (src/game/modules/valleyExplorer.tsx).
 *
 * The module never reads a name, phone number or any other identity field. `studentId` is the opaque
 * per-student storage scope the app hands every module (GameContext.scope), used only to tell one student's
 * saved game from another's on a shared phone; it is never put into an event.
 */
import type { AssessmentEvent } from './contract/events.ts';
import type { EventSink } from './services/sinks.ts';
import type { KeyValueStore } from './services/storage.ts';
import type { AssessmentOutput } from './core/summary.ts';

export interface RahYaabHostAdapter {
  /** opaque per-student scope (never a name, id, phone or CNIC/B-Form number) */
  studentId: string;
  /** the module refuses to start (and records nothing) unless the host confirms consent + assent */
  consentGranted: boolean;
  language: 'en' | 'ur';
  /** 'student' = normal use; 'research' = pilot study; 'demo' = supervisor demo, data flagged as demo */
  mode: 'student' | 'research' | 'demo';
  /** The game's own copy of its event log (it resumes from it). The app does not upload from here: it takes
   * every event through `onEvent` below, straight into its encrypted outbox. */
  eventSink: EventSink;
  /** the app's ENCRYPTED store (src/game/localStore.ts); there is no unencrypted default any more */
  storage: KeyValueStore;
  /** called once when the journey is finished and results are computed */
  onComplete: (output: AssessmentOutput) => void | Promise<void>;
  /** called when the student leaves the module (progress is already saved) */
  onExit: () => void;
  appVersion?: string;
  /** injectable for tests */
  newId?: () => string;
  now?: () => number;

  // ---- added for the Rahyaab app (the week loop plays the 8 stops over four weeks) -----------------------
  /** Called at once, in order, for every event the game records. The app turns each into agreed envelope
   * events and passes them to host.emit (src/game/valleyBridge.ts). Must not throw. */
  onEvent?: (event: AssessmentEvent) => void;
  /** This week's step ends when this many stops (1-8) are finished and their journal page is answered. */
  stopAfterLevel?: number;
  /** This week's step ends when the closing reflection is done (the last step: it needs all 8 stops). */
  untilReflection?: boolean;
  /** The step's goal was reached; the app saves the place and goes on. Called once. */
  onStepComplete?: () => void;
  /** The app's accessibility settings (FR-97). Sound effects and haptics are on unless turned off; with
   * reducedMotion the reward animations become still cards. */
  sound?: boolean;
  haptics?: boolean;
  reducedMotion?: boolean;
}
