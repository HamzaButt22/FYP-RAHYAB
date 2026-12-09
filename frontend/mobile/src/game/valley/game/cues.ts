/**
 * Which sound and reward animation each recorded event gets (pure, tested in cues.test.ts).
 *
 * Fairness rule, as for coins (rewards.ts): feedback must not change the evidence. So
 *  - every interest choice (route, activity, role) gets the SAME cue, whatever was chosen;
 *  - a puzzle answer gets the SAME cue whether it was right or wrong (attempts are rewarded, not answers);
 *  - practice items and optional steps get no coin cue, because they earn no coins.
 * Sound is never needed to play: every cue also has something to see.
 */
import type { AssessmentEvent } from '../contract/events.ts';

export type SoundCue = 'choice' | 'attempt' | 'coin' | 'stop_complete' | 'page';

export interface Cue {
  sound: SoundCue;
  /** the coin chip in the top bar does a little bounce */
  coinBump: boolean;
  /** the big "stop finished" celebration (stamp, coins, sparkles) */
  celebrate: boolean;
}

export function cueForEvent(e: Pick<AssessmentEvent, 'event_type' | 'event_data'>): Cue | null {
  const d = (e.event_data ?? {}) as Record<string, unknown>;
  switch (e.event_type) {
    case 'ROUTE_CHOICE':
    case 'ACTIVITY_CHOICE':
    case 'ROLE_SELECTED':
      return { sound: 'choice', coinBump: false, celebrate: false };
    case 'ITEM_RESPONSE':
      return { sound: 'attempt', coinBump: !d.practice, celebrate: false };
    case 'ACTIVITY_END':
      return { sound: 'coin', coinBump: true, celebrate: false };
    case 'LEVEL_COMPLETE':
      return { sound: 'stop_complete', coinBump: true, celebrate: true };
    case 'BIG5_RESPONSE':
    case 'REFLECTION_RESPONSE':
      return { sound: 'page', coinBump: false, celebrate: false };
    default:
      return null;
  }
}
