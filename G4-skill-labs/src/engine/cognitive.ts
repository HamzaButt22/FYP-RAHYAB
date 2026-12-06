export type SwitchMap = Record<'A' | 'B' | 'C', boolean>;

export interface LogicRule {
  id: string;
  label: string;
  check: (s: SwitchMap) => boolean;
}

export interface BooleanVaultLevel {
  id: string;
  title: string;
  rules: LogicRule[];
}

export const BOOLEAN_VAULT_LEVELS: BooleanVaultLevel[] = [
  {
    id: 'vault-1',
    title: 'Vault Lock 1: Security Circuit',
    rules: [
      { id: 'r1', label: 'If A is ON, then B must be ON (A → B)', check: (s) => !s.A || s.B },
      { id: 'r2', label: 'B and C cannot both be ON', check: (s) => !(s.B && s.C) },
      { id: 'r3', label: 'At least two switches must be ON', check: (s) => Number(s.A) + Number(s.B) + Number(s.C) >= 2 },
    ],
  },
  {
    id: 'vault-2',
    title: 'Vault Lock 2: Lab Timetable',
    rules: [
      { id: 'r1', label: 'Either A or C is ON, but not both (A XOR C)', check: (s) => s.A !== s.C },
      { id: 'r2', label: 'If C is ON, then B must be OFF', check: (s) => !s.C || !s.B },
      { id: 'r3', label: 'A is OFF if and only if B is OFF (A ↔ B)', check: (s) => s.A === s.B },
      { id: 'r4', label: 'B is ON', check: (s) => s.B },
    ],
  },
];

export function evaluateBooleanVault(
  level: BooleanVaultLevel,
  switches: SwitchMap,
): { allSatisfied: boolean; ruleResults: { id: string; label: string; ok: boolean }[] } {
  const ruleResults = level.rules.map((r) => ({ id: r.id, label: r.label, ok: r.check(switches) }));
  return {
    allSatisfied: ruleResults.every((r) => r.ok),
    ruleResults,
  };
}

// --- Spatial Blueprint & Rotation (Gv) ---

export type Grid = number[][]; // 3x3 or 4x4 binary shape matrix

export interface SpatialPuzzle {
  id: string;
  prompt: string;
  target: Grid;
  correctId: string;
  options: { id: string; label: string; grid: Grid }[];
}

export function rotate90(grid: Grid): Grid {
  const rows = grid.length;
  const cols = grid[0].length;
  const out: Grid = Array.from({ length: cols }, () => Array(rows).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out[c][rows - 1 - r] = grid[r][c];
    }
  }
  return out;
}

export function gridsEqual(a: Grid, b: Grid): boolean {
  if (a.length !== b.length || a[0].length !== b[0].length) return false;
  return a.every((row, r) => row.every((val, c) => val === b[r][c]));
}

export function isPureRotation(target: Grid, candidate: Grid): boolean {
  let cur = target;
  for (let i = 0; i < 4; i++) {
    if (gridsEqual(cur, candidate)) return true;
    cur = rotate90(cur);
  }
  return false;
}

export const SPATIAL_PUZZLES: SpatialPuzzle[] = [
  {
    id: 'sp-1',
    prompt: 'Which tile is a pure rotation (not flipped) of the L-bracket?',
    target: [
      [1, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
    ],
    correctId: 'opt-b',
    options: [
      {
        id: 'opt-a',
        label: 'Option A',
        grid: [
          [0, 0, 1],
          [0, 0, 1],
          [0, 1, 1],
        ], // horizontal mirror
      },
      {
        id: 'opt-b',
        label: 'Option B',
        grid: [
          [1, 1, 1],
          [1, 0, 0],
          [0, 0, 0],
        ], // 90 deg clockwise rotation
      },
      {
        id: 'opt-c',
        label: 'Option C',
        grid: [
          [1, 1, 0],
          [0, 1, 0],
          [0, 1, 0],
        ], // mirror + rotation
      },
    ],
  },
  {
    id: 'sp-2',
    prompt: 'Which roof bracket matches the target shape after turning?',
    target: [
      [0, 1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ],
    correctId: 'opt-c',
    options: [
      {
        id: 'opt-a',
        label: 'Option A',
        grid: [
          [0, 1, 0],
          [0, 1, 1],
          [0, 0, 1],
        ], // mirror
      },
      {
        id: 'opt-b',
        label: 'Option B',
        grid: [
          [1, 0, 0],
          [1, 1, 1],
          [0, 0, 0],
        ], // different shape
      },
      {
        id: 'opt-c',
        label: 'Option C',
        grid: [
          [1, 1, 0],
          [0, 1, 1],
          [0, 0, 0],
        ], // 90 deg clockwise rotation
      },
    ],
  },
];

// --- Train Dispatch Working Memory (Gwm) ---

export interface DispatchRound {
  id: string;
  sequence: number[];
  mathPrompt: string;
  mathAnswer: number;
  mathChoices: number[];
}

export const DISPATCH_ROUNDS: DispatchRound[] = [
  {
    id: 'disp-1',
    sequence: [3, 7, 2, 5],
    mathPrompt: 'Ticket check: 14 + 9 = ?',
    mathAnswer: 23,
    mathChoices: [21, 23, 24, 19],
  },
  {
    id: 'disp-2',
    sequence: [8, 1, 6, 4, 9],
    mathPrompt: 'Ticket check: 36 - 18 = ?',
    mathAnswer: 18,
    mathChoices: [16, 18, 22, 14],
  },
];

export function checkDispatchRecall(expected: number[], actual: number[]): boolean {
  if (expected.length !== actual.length) return false;
  return expected.every((v, i) => v === actual[i]);
}
