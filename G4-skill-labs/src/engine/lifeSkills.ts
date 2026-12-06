export interface FamilyChoice {
  id: string;
  text: string;
  trustDelta: number;
  clarityDelta: number;
  reply: string;
}

export interface FamilyScene {
  id: string;
  speaker: string;
  line: string;
  choices: FamilyChoice[];
}

export interface FamilyTalkState {
  turn: number;
  trust: number;
  clarity: number;
  lastReply: string | null;
  outcome: 'ongoing' | 'strong' | 'stalled';
}

export const FAMILY_TALK_SCENES: FamilyScene[] = [
  {
    id: 'ft-1',
    speaker: 'Abbu',
    line: 'Your cousin got into MBBS. Pre-Medical is safe and respected. Why are you showing me ICS and Engineering?',
    choices: [
      {
        id: 'c1-ack',
        text: 'You want me to have a stable future, Abbu. Can I show you what my 4-week Blueprint found about my strengths?',
        trustDelta: 15,
        clarityDelta: 15,
        reply: 'Abbu pauses and nods: "Okay, show me what this Blueprint actually says."',
      },
      {
        id: 'c1-argue',
        text: 'Nobody listens to me! I am definitely not doing Biology no matter what.',
        trustDelta: -20,
        clarityDelta: 0,
        reply: 'Abbu frowns: "Do not raise your voice. We are only trying to protect your future."',
      },
    ],
  },
  {
    id: 'ft-2',
    speaker: 'Ammi',
    line: 'Even if you like computers, how do we know you will actually enjoy the work and find a good job?',
    choices: [
      {
        id: 'c2-sim',
        text: 'I tried the Solar & Bug Hunter labs here, and ICS also keeps Engineering open with Maths as Plan B.',
        trustDelta: 15,
        clarityDelta: 25,
        reply: 'Ammi smiles slightly: "Good — knowing there is a backup plan makes me feel calmer."',
      },
      {
        id: 'c2-vague',
        text: 'Everyone makes money on computers these days, trust me.',
        trustDelta: -10,
        clarityDelta: -10,
        reply: 'Ammi looks worried: "That sounds like a guess, not a real plan."',
      },
    ],
  },
];

export function initialFamilyState(): FamilyTalkState {
  return {
    turn: 0,
    trust: 50,
    clarity: 40,
    lastReply: null,
    outcome: 'ongoing',
  };
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function stepFamilyTalk(state: FamilyTalkState, choice: FamilyChoice): FamilyTalkState {
  const trust = clamp(state.trust + choice.trustDelta);
  const clarity = clamp(state.clarity + choice.clarityDelta);
  const nextTurn = state.turn + 1;

  let outcome: FamilyTalkState['outcome'] = 'ongoing';
  if (trust < 25 || clarity < 25) {
    outcome = 'stalled';
  } else if (nextTurn >= FAMILY_TALK_SCENES.length) {
    outcome = trust >= 65 && clarity >= 65 ? 'strong' : 'stalled';
  }

  return {
    turn: nextTurn,
    trust,
    clarity,
    lastReply: choice.reply,
    outcome,
  };
}

// --- Effort & Strategy Lab (Growth Mindset) ---

export interface MindsetChallenge {
  id: string;
  safePrompt: string;
  safeOptions: string[];
  safeAnswerIndex: number;
  stretchPrompt: string;
  stretchOptions: string[];
  stretchAnswerIndex: number;
  strategies: { id: string; label: string }[];
  bestStrategyId: string;
}

export const MINDSET_CHALLENGES: MindsetChallenge[] = [
  {
    id: 'ms-1',
    safePrompt: 'Safe (Warm-up): What is the next number in 4, 8, 12, 16, ...?',
    safeOptions: ['18', '20', '24'],
    safeAnswerIndex: 1,
    stretchPrompt: 'Stretch (Pattern Jump): Find the next number in 2, 6, 12, 20, 30, ...',
    stretchOptions: ['38', '40', '42'],
    stretchAnswerIndex: 2,
    strategies: [
      { id: 'diff', label: 'Write down the gap between each pair (+4, +6, +8, +10...)' },
      { id: 'guess', label: 'Pick a random even number quickly' },
    ],
    bestStrategyId: 'diff',
  },
];

export function evaluateMindsetChoice(
  _challenge: MindsetChallenge,
  mode: 'safe' | 'stretch',
  correct: boolean,
  strategyId?: string,
): { growthPoints: number; needsStrategyShift: boolean; message: string } {
  if (mode === 'safe') {
    return {
      growthPoints: correct ? 2 : 0,
      needsStrategyShift: false,
      message: correct ? 'Steady warm-up complete (+2 Growth).' : 'Give that pattern one more look!',
    };
  }
  if (!correct) {
    return {
      growthPoints: 0,
      needsStrategyShift: true,
      message: 'Stretch problems are meant to challenge you. Pick a strategy shift!',
    };
  }
  const bonus = strategyId ? 6 : 5;
  return {
    growthPoints: bonus,
    needsStrategyShift: false,
    message: strategyId
      ? `Brilliant comeback! Changing strategy turned a miss into +${bonus} Growth.`
      : `Stretch solved! Pushing beyond comfort earned +${bonus} Growth.`,
  };
}
