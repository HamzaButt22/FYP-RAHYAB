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
  {
    id: 'vault-3',
    title: 'Vault Lock 3: One Light Only',
    rules: [
      { id: 'r1', label: 'Exactly one switch is ON', check: (s) => Number(s.A) + Number(s.B) + Number(s.C) === 1 },
      { id: 'r2', label: 'A is OFF', check: (s) => !s.A },
      { id: 'r3', label: 'If B is ON, then C must be ON (B → C)', check: (s) => !s.B || s.C },
    ],
  },
  {
    id: 'vault-4',
    title: 'Vault Lock 4: Twin Switches',
    rules: [
      { id: 'r1', label: 'A or C is ON (or both)', check: (s) => s.A || s.C },
      { id: 'r2', label: 'If A is ON, then B must be OFF', check: (s) => !s.A || !s.B },
      { id: 'r3', label: 'If C is OFF, then B must be ON', check: (s) => s.C || s.B },
      { id: 'r4', label: 'A is ON exactly when C is ON (A ↔ C)', check: (s) => s.A === s.C },
    ],
  },
  {
    id: 'vault-5',
    title: 'Vault Lock 5: Chain Reaction',
    rules: [
      { id: 'r1', label: 'If B is OFF, then A must be OFF', check: (s) => s.B || !s.A },
      { id: 'r2', label: 'C is ON, or B is OFF', check: (s) => s.C || !s.B },
      { id: 'r3', label: 'At least two switches are ON', check: (s) => Number(s.A) + Number(s.B) + Number(s.C) >= 2 },
      { id: 'r4', label: 'A is ON', check: (s) => s.A },
    ],
  },
  {
    id: 'vault-6',
    title: 'Vault Lock 6: The Master Code',
    rules: [
      { id: 'r1', label: 'A and B are not both ON', check: (s) => !(s.A && s.B) },
      { id: 'r2', label: 'If C is ON, then A must be ON (C → A)', check: (s) => !s.C || s.A },
      { id: 'r3', label: 'If A is ON, then C must be ON (A → C)', check: (s) => !s.A || s.C },
      { id: 'r4', label: 'Exactly one switch is ON', check: (s) => Number(s.A) + Number(s.B) + Number(s.C) === 1 },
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

export interface RotatePuzzle {
  kind: 'rotate';
  id: string;
  prompt: string;
  target: Grid;
  correctId: string;
  options: { id: string; label: string; grid: Grid }[];
}

/** Stack of cubes drawn in 3D; heights[r][c] cubes stand on each square and none float. */
export interface StackPuzzle {
  kind: 'stack';
  id: string;
  prompt: string;
  heights: Grid;
  choices: number[];
}

/** Flat box nets; exactly one folds into a closed cube. */
export interface NetPuzzle {
  kind: 'net';
  id: string;
  prompt: string;
  correctId: string;
  options: { id: string; label: string; grid: Grid }[];
}

export type SpatialPuzzle = RotatePuzzle | StackPuzzle | NetPuzzle;

export function mirror(grid: Grid): Grid {
  return grid.map((row) => [...row].reverse());
}

/** True if the option is the target flipped (in any turn) but not just turned. */
export function isMirrorOnly(target: Grid, candidate: Grid): boolean {
  return !isPureRotation(target, candidate) && isPureRotation(mirror(target), candidate);
}

export function countCubes(heights: Grid): number {
  return heights.flat().reduce((a, b) => a + b, 0);
}

type Faces = { top: number; bottom: number; north: number; south: number; east: number; west: number };

/** Rolls a die across the net; it folds into a cube only if all six squares land on different faces. */
export function foldsToCube(grid: Grid): boolean {
  const cells: [number, number][] = [];
  grid.forEach((row, r) => row.forEach((v, c) => v && cells.push([r, c])));
  if (cells.length !== 6) return false;
  const key = (r: number, c: number) => `${r},${c}`;
  const inNet = new Set(cells.map(([r, c]) => key(r, c)));
  const seen = new Map<string, number>();
  const stack: [number, number, Faces][] = [[cells[0][0], cells[0][1], { top: 0, bottom: 1, north: 2, south: 3, east: 4, west: 5 }]];
  while (stack.length) {
    const [r, c, f] = stack.pop()!;
    if (seen.has(key(r, c))) continue;
    seen.set(key(r, c), f.bottom);
    const rolls: [number, number, Faces][] = [
      [r, c + 1, { ...f, bottom: f.east, east: f.top, top: f.west, west: f.bottom }],
      [r, c - 1, { ...f, bottom: f.west, west: f.top, top: f.east, east: f.bottom }],
      [r + 1, c, { ...f, bottom: f.south, south: f.top, top: f.north, north: f.bottom }],
      [r - 1, c, { ...f, bottom: f.north, north: f.top, top: f.south, south: f.bottom }],
    ];
    for (const next of rolls) if (inNet.has(key(next[0], next[1]))) stack.push(next);
  }
  return seen.size === 6 && new Set(seen.values()).size === 6;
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
    kind: 'rotate',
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
    kind: 'rotate',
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
  {
    kind: 'stack',
    id: 'sp-3',
    prompt: 'How many cubes are in this small stack? No cubes float in the air.',
    heights: [
      [2, 1],
      [1, 1],
    ],
    choices: [4, 5, 6],
  },
  {
    kind: 'stack',
    id: 'sp-4',
    prompt: 'Count every cube, even the ones you cannot see behind the front.',
    heights: [
      [3, 2, 1],
      [2, 1, 0],
      [1, 0, 0],
    ],
    choices: [8, 9, 10, 11],
  },
  {
    kind: 'net',
    id: 'sp-5',
    prompt: 'Which flat net folds into a closed box?',
    correctId: 'opt-a',
    options: [
      { id: 'opt-a', label: 'Net A', grid: [[0, 1, 0], [1, 1, 1], [0, 1, 0], [0, 1, 0]] },
      { id: 'opt-b', label: 'Net B', grid: [[1, 1, 1], [1, 1, 1]] },
      { id: 'opt-c', label: 'Net C', grid: [[1, 1, 1, 1, 1], [0, 1, 0, 0, 0]] },
    ],
  },
  {
    kind: 'net',
    id: 'sp-6',
    prompt: 'Harder: only one of these folds into a cube. Imagine each flap folding up.',
    correctId: 'opt-b',
    options: [
      { id: 'opt-a', label: 'Net A', grid: [[1, 1, 0], [0, 1, 1], [0, 1, 1]] },
      { id: 'opt-b', label: 'Net B', grid: [[1, 1, 0, 0], [0, 1, 1, 0], [0, 0, 1, 1]] },
      { id: 'opt-c', label: 'Net C', grid: [[1, 1, 1, 1], [1, 0, 0, 1]] },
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
  { id: 'disp-1', sequence: [3, 7, 2], mathPrompt: 'Ticket check: 8 + 5 = ?', mathAnswer: 13, mathChoices: [12, 13, 14, 15] },
  { id: 'disp-2', sequence: [5, 1, 9, 4], mathPrompt: 'Ticket check: 14 + 9 = ?', mathAnswer: 23, mathChoices: [21, 23, 24, 19] },
  { id: 'disp-3', sequence: [8, 1, 6, 4, 9], mathPrompt: 'Ticket check: 36 − 18 = ?', mathAnswer: 18, mathChoices: [16, 18, 22, 14] },
  { id: 'disp-4', sequence: [2, 9, 5, 7, 3, 6], mathPrompt: 'Ticket check: 7 × 6 = ?', mathAnswer: 42, mathChoices: [36, 42, 48, 49] },
  { id: 'disp-5', sequence: [6, 3, 8, 1, 7, 4, 2], mathPrompt: 'Ticket check: 50 − 27 = ?', mathAnswer: 23, mathChoices: [23, 27, 33, 17] },
];

export function checkDispatchRecall(expected: number[], actual: number[]): boolean {
  if (expected.length !== actual.length) return false;
  return expected.every((v, i) => v === actual[i]);
}
