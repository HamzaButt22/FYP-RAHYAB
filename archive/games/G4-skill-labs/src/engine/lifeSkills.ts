export interface FamilyChoice {
  id: string;
  text: string;
  trustDelta: number;
  clarityDelta: number;
  reply: string;
}

export type Speaker = 'Abbu' | 'Ammi' | 'Dadi' | 'Bhai' | 'Phuppo';

export interface FamilyScene {
  id: string;
  speaker: Speaker;
  line: string;
  choices: FamilyChoice[];
}

export interface FamilyScenario {
  id: string;
  title: string;
  setup: string;
  scenes: FamilyScene[];
  takeaway: string[];
}

export interface FamilyTalkState {
  turn: number;
  trust: number;
  clarity: number;
  lastReply: string | null;
  picks: FamilyChoice[];
  outcome: 'ongoing' | 'strong' | 'stalled';
}

const good = (id: string, text: string, reply: string, trust = 15, clarity = 15): FamilyChoice => ({ id, text, reply, trustDelta: trust, clarityDelta: clarity });
const okay = (id: string, text: string, reply: string, trust = 5, clarity = 0): FamilyChoice => ({ id, text, reply, trustDelta: trust, clarityDelta: clarity });
const poor = (id: string, text: string, reply: string, trust = -20, clarity = 0): FamilyChoice => ({ id, text, reply, trustDelta: trust, clarityDelta: clarity });

export const FAMILY_TALK_SCENARIOS: FamilyScenario[] = [
  {
    id: 'stream',
    title: 'Pre-Medical or ICS?',
    setup: 'Your cousin got into MBBS. Abbu wants you to take Pre-Medical. Your Blueprint points to ICS and Engineering.',
    scenes: [
      {
        id: 's1', speaker: 'Abbu',
        line: 'Your cousin got into MBBS. Pre-Medical is safe and respected. Why are you showing me ICS?',
        choices: [
          good('a', 'You want a stable future for me, Abbu. Can I show you what my Blueprint found about my strengths?', 'Abbu pauses: "Okay. Show me what it says."'),
          okay('b', 'I just like computers more than biology.', 'Abbu shrugs: "Liking is not enough. Jobs matter."'),
          poor('c', 'Nobody listens to me! I am not doing Biology, full stop.', 'Abbu frowns: "Do not raise your voice. We are trying to protect you."'),
        ],
      },
      {
        id: 's2', speaker: 'Ammi',
        line: 'Even if you like computers, how do we know you will enjoy the work and find a job?',
        choices: [
          good('a', 'I tried the Bug Hunter and Solar labs. ICS also keeps Engineering open as Plan B.', 'Ammi smiles a little: "A backup plan makes me calmer."', 10, 25),
          okay('b', 'Many people work with computers these days.', 'Ammi nods slowly: "Yes, but what about you?"', 0, 5),
          poor('c', 'Everyone makes money on computers. Trust me.', 'Ammi looks worried: "That sounds like a guess, not a plan."', -10, -10),
        ],
      },
      {
        id: 's3', speaker: 'Dadi',
        line: 'In our family, doctors are respected. People will ask why you did not try.',
        choices: [
          good('a', 'I respect doctors too, Dadi. Engineers build the hospitals and machines doctors use. I can make you proud that way.', 'Dadi laughs softly: "Machines for doctors? Acha, that is something."'),
          okay('b', 'People will always talk, Dadi.', 'Dadi sighs: "Hmm. That is true, but it still matters to me."'),
          poor('c', 'That is old thinking, Dadi.', 'Dadi goes quiet and looks away.'),
        ],
      },
      {
        id: 's4', speaker: 'Abbu',
        line: 'If we agree to ICS, what is your plan for the next two years?',
        choices: [
          good('a', 'Maths tuition twice a week, one coding project each term, and we check my marks together after first term.', 'Abbu nods: "A plan with check-ins. I can agree to that."', 15, 20),
          okay('b', 'I will study hard, promise.', 'Abbu: "Promises are good. A plan is better."', 5, 0),
          poor('c', 'I will figure it out later.', 'Abbu shakes his head: "Later is not a plan."', -15, -10),
        ],
      },
    ],
    takeaway: ['Start by naming their worry before your wish.', 'Show evidence, like your Blueprint and labs you tried.', 'Offer a Plan B and a time to check progress.'],
  },
  {
    id: 'hostel',
    title: 'Hostel in Lahore or College Nearby?',
    setup: 'You got into a strong college in Lahore. It needs a hostel. There is an okay college 20 minutes from home.',
    scenes: [
      {
        id: 's1', speaker: 'Ammi',
        line: 'Lahore is far. Who will look after you? What if you get sick?',
        choices: [
          good('a', 'I know you worry, Ammi. The hostel has a warden, and I will call you every night at 9.', 'Ammi breathes out: "Every night? Okay… tell me more."'),
          okay('b', 'Many students live in hostels.', 'Ammi: "Other students are not my child."'),
          poor('c', 'I am not a baby anymore!', 'Ammi looks hurt: "I never said you were."'),
        ],
      },
      {
        id: 's2', speaker: 'Abbu',
        line: 'The hostel and fees cost a lot. We also have your sister\'s school fees.',
        choices: [
          good('a', 'Can we write down the full cost together? I can apply for the college need-based scholarship too.', 'Abbu takes out a notebook: "Let us see the real numbers."', 15, 20),
          okay('b', 'I will try to spend less there.', 'Abbu: "Try is good. But how much is it?"', 5, 0),
          poor('c', 'Other parents manage it somehow.', 'Abbu is quiet. His jaw tightens.', -20, -5),
        ],
      },
      {
        id: 's3', speaker: 'Bhai',
        line: 'The college here is fine. I studied there. Why waste money?',
        choices: [
          good('a', 'You did well there, Bhai. The Lahore college has a lab for my subject. Can you help me compare both?', 'Bhai shrugs, then smiles: "Fine. Send me both websites."'),
          okay('b', 'Lahore is just better.', 'Bhai: "Better how? Give me a reason."', 0, 0),
          poor('c', 'You do not understand my goals.', 'Bhai rolls his eyes: "Okay, do what you want."'),
        ],
      },
      {
        id: 's4', speaker: 'Abbu',
        line: 'So what do you suggest?',
        choices: [
          good('a', 'Let me apply for the scholarship. If I get it, Lahore. If not, the college here, and I join the Lahore summer course.', 'Abbu nods: "Two paths, both sensible. Good thinking."', 15, 20),
          okay('b', 'Whatever you decide, Abbu.', 'Abbu: "I want to hear what you think too."', 5, -5),
          poor('c', 'Lahore or nothing.', 'Abbu: "Then it may be nothing."', -20, -10),
        ],
      },
    ],
    takeaway: ['Treat money worries as real. Look at the numbers together.', 'Ask for help instead of arguing with siblings.', 'Offer two good options, not one demand.'],
  },
  {
    id: 'shop',
    title: 'The Family Shop or Evening Tuition?',
    setup: 'Abbu needs help at the family shop in the evenings. You want to join a maths tuition for the entry test.',
    scenes: [
      {
        id: 's1', speaker: 'Abbu',
        line: 'The shop is busy after Asr. I need you there. Tuition can wait.',
        choices: [
          good('a', 'I want to help you, Abbu. The shop feeds our family. Can we look at my week together?', 'Abbu softens: "Okay. Show me your week."'),
          okay('b', 'But I really need the tuition.', 'Abbu: "And I really need help."'),
          poor('c', 'The shop is your job, not mine.', 'Abbu stares: "This shop paid for your school."', -25, 0),
        ],
      },
      {
        id: 's2', speaker: 'Ammi',
        line: 'Tuition fees are high. Is there a cheaper way to study?',
        choices: [
          good('a', 'There are free video lessons and past papers. Tuition helps most for the hard chapters only.', 'Ammi: "So maybe fewer days of tuition?"', 10, 25),
          okay('b', 'Tuition is the only way.', 'Ammi: "Is it really the only way?"', 5, -5),
          poor('c', 'Everyone else goes, so I must too.', 'Ammi frowns: "We are not everyone else."', -15, -5),
        ],
      },
      {
        id: 's3', speaker: 'Bhai',
        line: 'I can cover the shop two evenings if you do my Saturday shift.',
        choices: [
          good('a', 'Deal, Bhai. Thank you! I will do Saturdays without being reminded.', 'Bhai grins: "Write it on the fridge so you remember."'),
          okay('b', 'Maybe. I will think about it.', 'Bhai: "Do not take too long."', 5, 0),
          poor('c', 'Saturdays are my only free day. No.', 'Bhai: "Then do not ask me for help."', -20, -5),
        ],
      },
      {
        id: 's4', speaker: 'Abbu',
        line: 'So how will this work?',
        choices: [
          good('a', 'Tuition Monday and Wednesday, shop the other evenings, Bhai covers two days, I do Saturdays. We try it for one month.', 'Abbu smiles: "One month trial. Fair."', 15, 20),
          okay('b', 'We will see how it goes.', 'Abbu: "I need to know who is at the shop."', 5, -5),
          poor('c', 'I will just skip the shop when I am tired.', 'Abbu: "Then I cannot count on you."', -20, -10),
        ],
      },
    ],
    takeaway: ['Respect what the family needs, not just what you need.', 'Look for cheaper options before asking for money.', 'A trade with a sibling and a one-month trial makes a fair plan.'],
  },
  {
    id: 'design',
    title: 'Design Is a Real Career',
    setup: 'You want to study design after Matric. Dadi and Phuppo think it is not a "proper" job.',
    scenes: [
      {
        id: 's1', speaker: 'Phuppo',
        line: 'Design? Drawing pictures all day? How will you earn?',
        choices: [
          good('a', 'Good question, Phuppo. Designers make app screens, logos and packaging. Can I show you some jobs?', 'Phuppo raises an eyebrow: "Show me, then."'),
          okay('b', 'It is more than drawing.', 'Phuppo: "Like what?"', 5, 0),
          poor('c', 'You would not get it.', 'Phuppo: "Hmph. Then do not ask me for anything."', -20, -5),
        ],
      },
      {
        id: 's2', speaker: 'Dadi',
        line: 'Your cousins are in banks and hospitals. What will people say?',
        choices: [
          good('a', 'The bank app your cousin uses was designed by someone, Dadi. That someone could be me.', 'Dadi laughs: "The phone app? Really?"'),
          okay('b', 'It does not matter what people say.', 'Dadi: "It matters to me, beta."', 0, 0),
          poor('c', 'I do not care about cousins.', 'Dadi looks sad and goes quiet.', -20, 0),
        ],
      },
      {
        id: 's3', speaker: 'Ammi',
        line: 'If design does not work out, what then?',
        choices: [
          good('a', 'I will keep Computer and Maths in Intermediate. That keeps ICS and IT open too.', 'Ammi nods: "So the door is not closed. Good."', 10, 25),
          okay('b', 'It will work out.', 'Ammi: "I hope so. But what if?"', 5, -5),
          poor('c', 'Why do you always think I will fail?', 'Ammi: "I did not say that…"', -15, -10),
        ],
      },
      {
        id: 's4', speaker: 'Dadi',
        line: 'Show me something you made, then.',
        choices: [
          good('a', 'Here is the Eid card I designed for our family. Abbu printed 50 for the shop.', 'Dadi holds it up: "This is beautiful! You made this?"', 20, 15),
          okay('b', 'I will show you later.', 'Dadi: "Hmm, later then."', 0, 0),
          poor('c', 'You will not like it anyway.', 'Dadi: "How do you know if you do not show me?"', -15, 0),
        ],
      },
    ],
    takeaway: ['Answer "how will you earn?" with real job examples.', 'Connect your path to things the family already values.', 'Keep a backup subject, and show real work you made.'],
  },
  {
    id: 'retake',
    title: 'Try the Entry Test Again?',
    setup: 'You missed the merit for your first choice by a few marks. You want one year to prepare and retake. A BSc seat is open now.',
    scenes: [
      {
        id: 's1', speaker: 'Abbu',
        line: 'A whole year at home? Your friends will be a year ahead.',
        choices: [
          good('a', 'That worries me too, Abbu. I lost marks in two sections, and I know which ones.', 'Abbu listens: "Which sections?"'),
          okay('b', 'A year is not that long.', 'Abbu: "It is long when you are waiting."'),
          poor('c', 'My friends do not matter.', 'Abbu: "That is not the point."', -20, 0),
        ],
      },
      {
        id: 's2', speaker: 'Phuppo',
        line: 'Relatives will ask why you are sitting at home.',
        choices: [
          good('a', 'I will not be sitting, Phuppo. I can teach Class 8 tuition while I prepare, and earn a little too.', 'Phuppo: "Teaching? That is respectable."'),
          okay('b', 'Let them ask.', 'Phuppo: "Easy to say."', 0, 0),
          poor('c', 'Tell them to mind their own business.', 'Phuppo gasps: "Beta! That is rude."', -20, -5),
        ],
      },
      {
        id: 's3', speaker: 'Ammi',
        line: 'What if you miss the merit again?',
        choices: [
          good('a', 'Then I take the BSc in the same field next year. I lose one year at most, but I tried fully.', 'Ammi holds your hand: "So both roads lead somewhere."', 10, 25),
          okay('b', 'I will not miss it.', 'Ammi: "I pray you are right."', 5, -5),
          poor('c', 'Then I give up on studying.', 'Ammi looks scared: "Do not say that!"', -15, -15),
        ],
      },
      {
        id: 's4', speaker: 'Abbu',
        line: 'Okay. How will we know you are on track?',
        choices: [
          good('a', 'I will do a full mock test every month and show you the results. If I am not improving by March, I take the BSc.', 'Abbu: "A clear deadline. I trust that."', 15, 20),
          okay('b', 'You can trust me.', 'Abbu: "I do. But a check helps both of us."', 5, 0),
          poor('c', 'Do not check on me. It adds pressure.', 'Abbu: "Then how will I know?"', -15, -10),
        ],
      },
    ],
    takeaway: ['Be honest about the risk before they say it.', 'Fill the year with something useful, like teaching.', 'Agree a check-in and a deadline for Plan B.'],
  },
];

export function initialFamilyState(): FamilyTalkState {
  return { turn: 0, trust: 50, clarity: 40, lastReply: null, picks: [], outcome: 'ongoing' };
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function stepFamilyTalk(state: FamilyTalkState, choice: FamilyChoice, sceneCount: number): FamilyTalkState {
  const trust = clamp(state.trust + choice.trustDelta);
  const clarity = clamp(state.clarity + choice.clarityDelta);
  const turn = state.turn + 1;

  let outcome: FamilyTalkState['outcome'] = 'ongoing';
  if (trust < 25 || clarity < 25) outcome = 'stalled';
  else if (turn >= sceneCount) outcome = trust >= 65 && clarity >= 65 ? 'strong' : 'stalled';

  return { turn, trust, clarity, lastReply: choice.reply, picks: [...state.picks, choice], outcome };
}

/** How a single answer landed, in words. */
export function choiceTone(choice: FamilyChoice): 'helped' | 'okay' | 'hurt' {
  const sum = choice.trustDelta + choice.clarityDelta;
  return sum >= 20 ? 'helped' : sum >= 0 ? 'okay' : 'hurt';
}

/** Low, Okay or High, so the meters read as words rather than scores. */
export function meterBand(value: number): 'low' | 'okay' | 'high' {
  return value >= 65 ? 'high' : value >= 40 ? 'okay' : 'low';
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
  tip: string;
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
    tip: 'Look at the gaps: 2 (+4) 6 (+6) 12 (+8) 20 (+10) 30 (+12) …',
  },
  {
    id: 'ms-2',
    safePrompt: 'Safe: 25% of 80 is …?',
    safeOptions: ['20', '25', '40'],
    safeAnswerIndex: 0,
    stretchPrompt: 'Stretch: A shirt costs Rs 1,200. It is 15% off. What do you pay?',
    stretchOptions: ['Rs 1,020', 'Rs 1,050', 'Rs 1,180'],
    stretchAnswerIndex: 0,
    strategies: [
      { id: 'split', label: 'Split it: 10% is 120, 5% is 60, so 15% is 180' },
      { id: 'round', label: 'Round the price to 1,000 and guess' },
    ],
    bestStrategyId: 'split',
    tip: '10% of 1,200 is 120. Half of that (5%) is 60. 120 + 60 = 180 off. 1,200 − 180 = ?',
  },
  {
    id: 'ms-3',
    safePrompt: 'Safe: Which word means the opposite of "ancient"?',
    safeOptions: ['old', 'modern', 'huge'],
    safeAnswerIndex: 1,
    stretchPrompt: 'Stretch: Doctor is to hospital as teacher is to …?',
    stretchOptions: ['student', 'school', 'book'],
    stretchAnswerIndex: 1,
    strategies: [
      { id: 'sentence', label: 'Make a sentence: "A doctor works in a hospital"' },
      { id: 'first', label: 'Pick the first word that comes to mind' },
    ],
    bestStrategyId: 'sentence',
    tip: 'Say it as a sentence: a doctor WORKS IN a hospital. A teacher WORKS IN a …?',
  },
  {
    id: 'ms-4',
    safePrompt: 'Safe: If 3 pens cost Rs 60, one pen costs …?',
    safeOptions: ['Rs 15', 'Rs 20', 'Rs 30'],
    safeAnswerIndex: 1,
    stretchPrompt: 'Stretch: 4 workers build a wall in 6 days. How many days for 8 workers?',
    stretchOptions: ['3 days', '12 days', '2 days'],
    stretchAnswerIndex: 0,
    strategies: [
      { id: 'total', label: 'Find the total work: 4 workers × 6 days = 24 worker-days' },
      { id: 'double', label: 'More workers, so double the days' },
    ],
    bestStrategyId: 'total',
    tip: 'The wall needs 24 worker-days. Share 24 between 8 workers.',
  },
  {
    id: 'ms-5',
    safePrompt: 'Safe: Next shape? ■ ▲ ■ ▲ ■ …',
    safeOptions: ['■', '▲', '●'],
    safeAnswerIndex: 1,
    stretchPrompt: 'Stretch: Next number? 1, 1, 2, 3, 5, 8, …',
    stretchOptions: ['11', '13', '16'],
    stretchAnswerIndex: 1,
    strategies: [
      { id: 'pairs', label: 'Look at how each number links to the two before it' },
      { id: 'gaps', label: 'Only look at the last two numbers' },
    ],
    bestStrategyId: 'pairs',
    tip: 'Add the two numbers before: 1 + 1 = 2, 1 + 2 = 3, 2 + 3 = 5, 3 + 5 = 8, so 5 + 8 = ?',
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
      message: correct ? 'Warm-up done. Steady steps count too.' : 'Give that one more look!',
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
      ? 'Brilliant comeback! Changing your strategy turned a miss into a win. That is how skills grow.'
      : 'Stretch solved! Pushing past your comfort zone is how skills grow.',
  };
}
