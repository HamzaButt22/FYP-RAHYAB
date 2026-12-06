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

export type VisitorRole = 'student' | 'teacher' | 'guest';

export interface GateVisitor {
  name: string;
  role: VisitorRole;
  hasPass: boolean;
  expectedGate: 'Main Gate' | 'Office Desk' | 'Blocked';
}

export type RuleCondition = 'isTeacher' | 'isStudent' | 'hasPass' | 'else';

export interface RouterRule {
  id: string;
  condition: RuleCondition;
  target: 'Main Gate' | 'Office Desk' | 'Blocked';
}

export interface BugHunterLevel {
  id: string;
  title: string;
  testCases: GateVisitor[];
  buggyRules: RouterRule[];
  solutionRules: RouterRule[];
}

export const BUG_HUNTER_LEVELS: BugHunterLevel[] = [
  {
    id: 'gate-router-1',
    title: 'School Gate Access Rules',
    testCases: [
      { name: 'Ayesha (Student)', role: 'student', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Sir Tariq (Teacher)', role: 'teacher', hasPass: false, expectedGate: 'Main Gate' },
      { name: 'Parent w/ Pass', role: 'guest', hasPass: true, expectedGate: 'Office Desk' },
      { name: 'Stranger (No Pass)', role: 'guest', hasPass: false, expectedGate: 'Blocked' },
    ],
    buggyRules: [
      { id: 'r1', condition: 'isStudent', target: 'Main Gate' },
      { id: 'r2', condition: 'hasPass', target: 'Blocked' }, // Bug: blocks guests with pass!
      { id: 'r3', condition: 'isTeacher', target: 'Office Desk' },
      { id: 'r4', condition: 'else', target: 'Blocked' },
    ],
    solutionRules: [
      { id: 'r1', condition: 'isStudent', target: 'Main Gate' },
      { id: 'r2', condition: 'isTeacher', target: 'Main Gate' },
      { id: 'r3', condition: 'hasPass', target: 'Office Desk' },
      { id: 'r4', condition: 'else', target: 'Blocked' },
    ],
  },
];

function matchesCondition(v: GateVisitor, cond: RuleCondition): boolean {
  switch (cond) {
    case 'isStudent':
      return v.role === 'student';
    case 'isTeacher':
      return v.role === 'teacher';
    case 'hasPass':
      return v.hasPass;
    case 'else':
      return true;
  }
}

export function evaluateBugRouter(
  level: BugHunterLevel,
  rules: RouterRule[],
): { allPassed: boolean; results: { visitor: GateVisitor; actual: string; ok: boolean }[] } {
  const results = level.testCases.map((visitor) => {
    const matched = rules.find((r) => matchesCondition(visitor, r.condition));
    const actual = matched ? matched.target : 'Blocked';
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
