export interface SolarBranch {
  id: string;
  label: string;
  amps: number;
  required: boolean;
}

export interface SolarLevel {
  id: string;
  title: string;
  voltage: number;
  maxAmps: number;
  minTargetAmps: number;
  branches: SolarBranch[];
  sampleSolution: Record<string, boolean>;
}

export const SOLAR_LEVELS: SolarLevel[] = [
  {
    id: 'solar-1',
    title: 'Evening Street Backup (12V Parallel)',
    voltage: 12,
    maxAmps: 10,
    minTargetAmps: 6,
    branches: [
      { id: 'clinic', label: 'Clinic Fridge (Required)', amps: 4, required: true },
      { id: 'lights', label: 'Study Hall LEDs (Required)', amps: 2, required: true },
      { id: 'fan', label: 'Ceiling Fan', amps: 3, required: false },
      { id: 'pump', label: 'Water Motor', amps: 6, required: false },
    ],
    sampleSolution: { clinic: true, lights: true, fan: true, pump: false },
  },
  {
    id: 'solar-2',
    title: 'Workshop Peak Load (24V)',
    voltage: 24,
    maxAmps: 14,
    minTargetAmps: 10,
    branches: [
      { id: 'router', label: 'School Wi-Fi & PC (Required)', amps: 3, required: true },
      { id: 'cold', label: 'Vaccine Cooler (Required)', amps: 5, required: true },
      { id: 'drill', label: 'Bench Drill', amps: 4, required: false },
      { id: 'heater', label: 'Tea Kettle', amps: 7, required: false },
    ],
    sampleSolution: { router: true, cold: true, drill: true, heater: false },
  },
  {
    id: 'solar-3',
    title: 'Mosque and Madrassa at Maghrib (12V)',
    voltage: 12,
    maxAmps: 12,
    minTargetAmps: 9,
    branches: [
      { id: 'speakers', label: 'Speakers (Required)', amps: 2, required: true },
      { id: 'lights', label: 'Prayer Hall Lights (Required)', amps: 3, required: true },
      { id: 'fans', label: 'Ceiling Fans', amps: 4, required: false },
      { id: 'cooler', label: 'Water Cooler', amps: 5, required: false },
      { id: 'iron', label: 'Clothes Iron', amps: 6, required: false },
    ],
    sampleSolution: { speakers: true, lights: true, fans: true, cooler: false, iron: false },
  },
  {
    id: 'solar-4',
    title: 'Village Clinic at Night (24V)',
    voltage: 24,
    maxAmps: 15,
    minTargetAmps: 12,
    branches: [
      { id: 'fridge', label: 'Medicine Fridge (Required)', amps: 5, required: true },
      { id: 'lamp', label: 'Exam Lamp (Required)', amps: 2, required: true },
      { id: 'phones', label: 'Phone Charging', amps: 1, required: false },
      { id: 'fan', label: 'Ward Fan', amps: 3, required: false },
      { id: 'kettle', label: 'Sterilising Kettle', amps: 6, required: false },
      { id: 'heater', label: 'Room Heater', amps: 8, required: false },
    ],
    sampleSolution: { fridge: true, lamp: true, phones: true, fan: false, kettle: true, heater: false },
  },
  {
    id: 'solar-5',
    title: 'School on Exam Day (48V)',
    voltage: 48,
    maxAmps: 18,
    minTargetAmps: 15,
    branches: [
      { id: 'pcs', label: 'Computer Lab (Required)', amps: 6, required: true },
      { id: 'projector', label: 'Hall Projector (Required)', amps: 3, required: true },
      { id: 'fans', label: 'Classroom Fans', amps: 4, required: false },
      { id: 'cooler', label: 'Water Cooler', amps: 5, required: false },
      { id: 'printer', label: 'Paper Printer', amps: 2, required: false },
      { id: 'ac', label: "Principal's AC", amps: 9, required: false },
    ],
    sampleSolution: { pcs: true, projector: true, fans: true, cooler: false, printer: true, ac: false },
  },
  {
    id: 'solar-6',
    title: 'Bazaar Evening Rush (48V)',
    voltage: 48,
    maxAmps: 20,
    minTargetAmps: 18,
    branches: [
      { id: 'cold', label: 'Cold Store (Required)', amps: 7, required: true },
      { id: 'shops', label: 'Shop Lights (Required)', amps: 3, required: true },
      { id: 'phones', label: 'Phone Stall', amps: 2, required: false },
      { id: 'juice', label: 'Juice Blender', amps: 4, required: false },
      { id: 'fans', label: 'Market Fans', amps: 5, required: false },
      { id: 'welder', label: 'Welding Shop', amps: 10, required: false },
    ],
    sampleSolution: { cold: true, shops: true, phones: false, juice: true, fans: true, welder: false },
  },
];

export function evaluateSolarGrid(
  level: SolarLevel,
  switches: Record<string, boolean>,
): { status: 'stable' | 'overload' | 'underpowered'; totalAmps: number; watts: number } {
  let totalAmps = 0;
  let allRequiredOn = true;

  for (const branch of level.branches) {
    const isOn = Boolean(switches[branch.id]);
    if (isOn) totalAmps += branch.amps;
    if (branch.required && !isOn) allRequiredOn = false;
  }

  const watts = totalAmps * level.voltage;
  if (totalAmps > level.maxAmps) {
    return { status: 'overload', totalAmps, watts };
  }
  if (!allRequiredOn || totalAmps < level.minTargetAmps) {
    return { status: 'underpowered', totalAmps, watts };
  }
  return { status: 'stable', totalAmps, watts };
}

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
