// --- Bug Hunter & Logic Router (ICS / CS) ---

export type VisitorRole = 'student' | 'teacher' | 'guest' | 'parent';
export type Gate = 'Main Gate' | 'Office Desk' | 'Blocked';

export interface GateVisitor {
  name: string;
  role: VisitorRole;
  hasPass: boolean;
  late?: boolean;
  expectedGate: Gate;
}

export type RuleCondition = 'isStudent' | 'isTeacher' | 'hasPass' | 'isLate' | 'else';

export interface RouterRule {
  id: string;
  condition: RuleCondition;
  target: Gate;
}

export interface BugHunterLevel {
  id: string;
  title: string;
  hint: string;
  testCases: GateVisitor[];
  buggyRules: RouterRule[];
  solutionRules: RouterRule[];
}

const rule = (id: string, condition: RuleCondition, target: Gate): RouterRule => ({ id, condition, target });

export const BUG_HUNTER_LEVELS: BugHunterLevel[] = [
  {
    id: 'gate-router-1',
    title: 'School Gate Access Rules',
    hint: 'Teachers use the Main Gate. Parents with a pass go to the Office Desk.',
    testCases: [
      { name: 'Ayesha', role: 'student', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Sir Tariq', role: 'teacher', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Parent', role: 'parent', hasPass: true, expectedGate: 'Office Desk' },
      { name: 'Stranger', role: 'guest', hasPass: false, expectedGate: 'Blocked' },
    ],
    buggyRules: [
      rule('r1', 'isStudent', 'Main Gate'),
      rule('r2', 'hasPass', 'Blocked'),
      rule('r3', 'isTeacher', 'Office Desk'),
      rule('r4', 'else', 'Blocked'),
    ],
    solutionRules: [
      rule('r1', 'isStudent', 'Main Gate'),
      rule('r2', 'isTeacher', 'Main Gate'),
      rule('r3', 'hasPass', 'Office Desk'),
      rule('r4', 'else', 'Blocked'),
    ],
  },
  {
    id: 'gate-router-2',
    title: 'Late Slip Line',
    hint: 'The first rule that matches wins. A late student must reach the late rule first.',
    testCases: [
      { name: 'Bilal', role: 'student', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Sana (late)', role: 'student', hasPass: false, late: true, expectedGate: 'Office Desk' },
      { name: 'Miss Hina', role: 'teacher', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Stranger', role: 'guest', hasPass: false, expectedGate: 'Blocked' },
    ],
    buggyRules: [
      rule('r1', 'isStudent', 'Main Gate'),
      rule('r2', 'isLate', 'Office Desk'),
      rule('r3', 'isTeacher', 'Main Gate'),
      rule('r4', 'else', 'Blocked'),
    ],
    solutionRules: [
      rule('r2', 'isLate', 'Office Desk'),
      rule('r1', 'isStudent', 'Main Gate'),
      rule('r3', 'isTeacher', 'Main Gate'),
      rule('r4', 'else', 'Blocked'),
    ],
  },
  {
    id: 'gate-router-3',
    title: 'Sports Day Passes',
    hint: 'Students got passes too today, but they still use the Main Gate.',
    testCases: [
      { name: 'Umar (pass)', role: 'student', hasPass: true, expectedGate: 'Main Gate' },
      { name: 'Parent', role: 'parent', hasPass: true, expectedGate: 'Office Desk' },
      { name: 'Sir Ali', role: 'teacher', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Stranger', role: 'guest', hasPass: false, expectedGate: 'Blocked' },
    ],
    buggyRules: [
      rule('r1', 'hasPass', 'Office Desk'),
      rule('r2', 'isStudent', 'Main Gate'),
      rule('r3', 'isTeacher', 'Main Gate'),
      rule('r4', 'else', 'Blocked'),
    ],
    solutionRules: [
      rule('r2', 'isStudent', 'Main Gate'),
      rule('r1', 'hasPass', 'Office Desk'),
      rule('r3', 'isTeacher', 'Main Gate'),
      rule('r4', 'else', 'Blocked'),
    ],
  },
  {
    id: 'gate-router-4',
    title: 'The Greedy ELSE',
    hint: 'ELSE matches everyone. Any rule below it never runs.',
    testCases: [
      { name: 'Zara', role: 'student', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Sir Kamran', role: 'teacher', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Parent', role: 'parent', hasPass: true, expectedGate: 'Office Desk' },
      { name: 'Delivery man', role: 'guest', hasPass: false, expectedGate: 'Blocked' },
    ],
    buggyRules: [
      rule('r1', 'isStudent', 'Main Gate'),
      rule('r2', 'else', 'Main Gate'),
      rule('r3', 'isTeacher', 'Main Gate'),
      rule('r4', 'hasPass', 'Office Desk'),
    ],
    solutionRules: [
      rule('r1', 'isStudent', 'Main Gate'),
      rule('r3', 'isTeacher', 'Main Gate'),
      rule('r4', 'hasPass', 'Office Desk'),
      rule('r2', 'else', 'Blocked'),
    ],
  },
  {
    id: 'gate-router-5',
    title: 'Teachers Are Never "Late"',
    hint: 'Late rules are only for students. Check teachers before the late rule.',
    testCases: [
      { name: 'Hamid (late)', role: 'student', hasPass: false, late: true, expectedGate: 'Office Desk' },
      { name: 'Miss Rabia (late)', role: 'teacher', hasPass: false, late: true, expectedGate: 'Main Gate' },
      { name: 'Ayaan', role: 'student', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Parent', role: 'parent', hasPass: true, expectedGate: 'Office Desk' },
      { name: 'Stranger', role: 'guest', hasPass: false, expectedGate: 'Blocked' },
    ],
    buggyRules: [
      rule('r1', 'isLate', 'Office Desk'),
      rule('r2', 'isTeacher', 'Main Gate'),
      rule('r3', 'isStudent', 'Main Gate'),
      rule('r4', 'hasPass', 'Blocked'),
      rule('r5', 'else', 'Blocked'),
    ],
    solutionRules: [
      rule('r2', 'isTeacher', 'Main Gate'),
      rule('r1', 'isLate', 'Office Desk'),
      rule('r3', 'isStudent', 'Main Gate'),
      rule('r4', 'hasPass', 'Office Desk'),
      rule('r5', 'else', 'Blocked'),
    ],
  },
  {
    id: 'gate-router-6',
    title: 'Exam Day Rush',
    hint: 'Everything is upside down. Start by moving ELSE to the bottom.',
    testCases: [
      { name: 'Noor', role: 'student', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Faraz (late)', role: 'student', hasPass: false, late: true, expectedGate: 'Office Desk' },
      { name: 'Sir Asad (late)', role: 'teacher', hasPass: false, late: true, expectedGate: 'Main Gate' },
      { name: 'Parent', role: 'parent', hasPass: true, expectedGate: 'Office Desk' },
      { name: 'Parent (no pass)', role: 'parent', hasPass: false, expectedGate: 'Blocked' },
      { name: 'Stranger', role: 'guest', hasPass: false, expectedGate: 'Blocked' },
    ],
    buggyRules: [
      rule('r1', 'else', 'Blocked'),
      rule('r2', 'isStudent', 'Main Gate'),
      rule('r3', 'isLate', 'Office Desk'),
      rule('r4', 'hasPass', 'Office Desk'),
      rule('r5', 'isTeacher', 'Office Desk'),
    ],
    solutionRules: [
      rule('r5', 'isTeacher', 'Main Gate'),
      rule('r3', 'isLate', 'Office Desk'),
      rule('r2', 'isStudent', 'Main Gate'),
      rule('r4', 'hasPass', 'Office Desk'),
      rule('r1', 'else', 'Blocked'),
    ],
  },
];

/** Moves one rule up (-1) or down (+1); order matters because the first match wins. */
export function moveRule(rules: RouterRule[], index: number, dir: -1 | 1): RouterRule[] {
  const to = index + dir;
  if (to < 0 || to >= rules.length) return rules;
  const next = [...rules];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

function matchesCondition(v: GateVisitor, cond: RuleCondition): boolean {
  switch (cond) {
    case 'isStudent':
      return v.role === 'student';
    case 'isTeacher':
      return v.role === 'teacher';
    case 'hasPass':
      return v.hasPass;
    case 'isLate':
      return Boolean(v.late);
    case 'else':
      return true;
  }
}

export function evaluateBugRouter(
  level: BugHunterLevel,
  rules: RouterRule[],
): { allPassed: boolean; results: { visitor: GateVisitor; actual: Gate; ok: boolean }[] } {
  const results = level.testCases.map((visitor) => {
    const matched = rules.find((r) => matchesCondition(visitor, r.condition));
    const actual: Gate = matched ? matched.target : 'Blocked';
    return { visitor, actual, ok: actual === visitor.expectedGate };
  });
  return {
    allPassed: results.every((r) => r.ok),
    results,
  };
}

// --- Clinic Triage Detective (Pre-Medical / Allied Health) ---

export interface TriageCase {
  id: string;
  patient: string;
  /** Numbers drawn on the vitals monitor. */
  monitor: { temp: number; pulse: number; spo2?: number };
  vitals: string[];
  checks: { id: string; label: string }[];
  careOptions: { id: string; label: string }[];
  correctCheckId: string;
  correctCareId: string;
  explanation: string;
}

export const TRIAGE_CASES: TriageCase[] = [
  {
    id: 'triage-1',
    patient: 'Bilal (15) — Played cricket in 41°C heat',
    monitor: { temp: 38.4, pulse: 112 },
    vitals: ['Temp: 38.4°C', 'Pulse: 112 bpm (fast)', 'Dizzy, dry lips, dark urine'],
    checks: [
      { id: 'bp_hydration', label: 'Check blood pressure & skin hydration' },
      { id: 'xray', label: 'Order a chest X-ray right away' },
      { id: 'cast', label: 'Wrap ankle in a plaster cast' },
    ],
    careOptions: [
      { id: 'ors_shade', label: 'Move to cool shade + Oral Rehydration Salts (ORS)' },
      { id: 'antibiotic', label: 'Give strong antibiotics immediately' },
      { id: 'run', label: 'Ask him to jog it off' },
    ],
    correctCheckId: 'bp_hydration',
    correctCareId: 'ors_shade',
    explanation: 'Fast pulse + dry lips after heat points to dehydration. ORS restores water and electrolytes (osmosis balance).',
  },
  {
    id: 'triage-2',
    patient: 'Sana (14) — Tired for 3 weeks in class',
    monitor: { temp: 36.8, pulse: 96, spo2: 97 },
    vitals: ['Temp: 36.8°C (normal)', 'Pale inner eyelids', 'Short of breath on stairs'],
    checks: [
      { id: 'cbc_hb', label: 'Check Hemoglobin (CBC blood test)' },
      { id: 'eye_chart', label: 'Check distance glasses prescription' },
    ],
    careOptions: [
      { id: 'iron_diet', label: 'Doctor check for iron/B12 + iron-rich foods' },
      { id: 'ice_pack', label: 'Put an ice pack on her forehead' },
    ],
    correctCheckId: 'cbc_hb',
    correctCareId: 'iron_diet',
    explanation: 'Pale eyelids + fatigue with normal temperature often signals low hemoglobin (anemia), reducing oxygen delivery.',
  },
  {
    id: 'triage-3',
    patient: 'Hassan (13) — Wheezing after a dust storm',
    monitor: { temp: 37.0, pulse: 104, spo2: 93 },
    vitals: ['Oxygen: 93% (low)', 'Pulse: 104 bpm (fast)', 'Wheezing, tight chest, has asthma'],
    checks: [
      { id: 'oxygen', label: 'Check oxygen level and listen to his breathing' },
      { id: 'urine', label: 'Ask for a urine test' },
      { id: 'eyes', label: 'Check his eyesight' },
    ],
    careOptions: [
      { id: 'inhaler', label: 'Sit him upright, help him use his reliever inhaler, call the doctor' },
      { id: 'lie_flat', label: 'Make him lie flat and go to sleep' },
      { id: 'cold_drink', label: 'Give him an ice-cold drink' },
    ],
    correctCheckId: 'oxygen',
    correctCareId: 'inhaler',
    explanation: 'Dust can make airways tighten. Sitting up and the reliever inhaler open the airways so more oxygen gets in.',
  },
  {
    id: 'triage-4',
    patient: 'Maryam (16) — Has diabetes and skipped lunch',
    monitor: { temp: 36.6, pulse: 108 },
    vitals: ['Pulse: 108 bpm (fast)', 'Shaky and sweaty', 'Confused when she talks'],
    checks: [
      { id: 'sugar', label: 'Check blood sugar with a glucometer' },
      { id: 'height', label: 'Measure her height and weight' },
      { id: 'xray', label: 'Order a chest X-ray' },
    ],
    careOptions: [
      { id: 'juice', label: 'Give juice or glucose sweets, check again, tell the doctor' },
      { id: 'insulin', label: 'Give her more insulin' },
      { id: 'wait', label: 'Let her rest without food' },
    ],
    correctCheckId: 'sugar',
    correctCareId: 'juice',
    explanation: 'Shaky, sweaty and confused after a missed meal points to low blood sugar. Quick sugar brings the level back up.',
  },
  {
    id: 'triage-5',
    patient: 'Ahmed (12) — Fever for 3 days in monsoon season',
    monitor: { temp: 39.2, pulse: 110 },
    vitals: ['Temp: 39.2°C (high)', 'Body and eye pain', 'Small red rash on arms'],
    checks: [
      { id: 'platelets', label: 'Blood test for platelet count (dengue check)' },
      { id: 'knee', label: 'X-ray of his knee' },
      { id: 'hearing', label: 'Hearing test' },
    ],
    careOptions: [
      { id: 'fluids', label: 'Lots of fluids, rest, paracetamol only, and see a doctor' },
      { id: 'aspirin', label: 'Give aspirin for the pain' },
      { id: 'sport', label: 'Play sport to sweat the fever out' },
    ],
    correctCheckId: 'platelets',
    correctCareId: 'fluids',
    explanation: 'Monsoon fever with rash and body pain can be dengue. Doctors avoid aspirin because it can make bleeding worse.',
  },
  {
    id: 'triage-6',
    patient: 'Rizwan (17) — Cut his hand on glass at the workshop',
    monitor: { temp: 36.9, pulse: 96 },
    vitals: ['Deep cut on the palm', 'Bleeding steadily', 'Feels a bit faint'],
    checks: [
      { id: 'wound', label: 'Look at the wound and how fast it bleeds' },
      { id: 'eye_chart', label: 'Check his eyesight' },
      { id: 'sugar', label: 'Check blood sugar first' },
    ],
    careOptions: [
      { id: 'pressure', label: 'Press a clean cloth on it, raise the hand, go for stitches' },
      { id: 'ice_only', label: 'Rub ice on it and send him back to work' },
      { id: 'open', label: 'Leave it open to dry in the air' },
    ],
    correctCheckId: 'wound',
    correctCareId: 'pressure',
    explanation: 'Firm pressure and raising the hand slow the bleeding so the blood can clot. A deep cut needs stitches.',
  },
];

export function evaluateTriageCase(
  triageCase: TriageCase,
  chosenCheckId: string,
  chosenCareId: string,
): { passed: boolean; feedback: string } {
  const passed = chosenCheckId === triageCase.correctCheckId && chosenCareId === triageCase.correctCareId;
  return {
    passed,
    feedback: passed ? triageCase.explanation : 'Check the vitals again: match the symptom to the body system under stress.',
  };
}
