export interface ScaleState {
  leftX: number;
  leftConst: number;
  rightX: number;
  rightConst: number;
}

export interface AlgebraLevel {
  id: string;
  title: string;
  equationLabel: string;
  initial: ScaleState;
  /** The hidden value of one x box; it sets how heavy each box is. */
  solution: number;
}

export type Side = 'left' | 'right';

export type ScaleOp =
  | { side: Side; kind: 'addConst'; amount: number }
  | { side: Side; kind: 'addX'; amount: number }
  | { side: Side; kind: 'divide'; divisor: number };

export const ALGEBRA_LEVELS: AlgebraLevel[] = [
  { id: 'alg-1', title: 'One box and some weights', equationLabel: 'x + 5 = 12', initial: { leftX: 1, leftConst: 5, rightX: 0, rightConst: 12 }, solution: 7 },
  { id: 'alg-2', title: 'Two boxes', equationLabel: '2x + 3 = 11', initial: { leftX: 2, leftConst: 3, rightX: 0, rightConst: 11 }, solution: 4 },
  { id: 'alg-3', title: 'Split three ways', equationLabel: '3x + 4 = 19', initial: { leftX: 3, leftConst: 4, rightX: 0, rightConst: 19 }, solution: 5 },
  { id: 'alg-4', title: 'Boxes on both pans', equationLabel: '3x + 2 = x + 10', initial: { leftX: 3, leftConst: 2, rightX: 1, rightConst: 10 }, solution: 4 },
  { id: 'alg-5', title: 'Bigger both sides', equationLabel: '4x + 1 = 2x + 11', initial: { leftX: 4, leftConst: 1, rightX: 2, rightConst: 11 }, solution: 5 },
  { id: 'alg-6', title: 'Master balance', equationLabel: '6x + 3 = 3x + 18', initial: { leftX: 6, leftConst: 3, rightX: 3, rightConst: 18 }, solution: 5 },
];

const X_KEY = { left: 'leftX', right: 'rightX' } as const;
const C_KEY = { left: 'leftConst', right: 'rightConst' } as const;

/** Applies one step to one pan. Returns null if the step is not allowed (no box to take, or not an even split). */
export function applyScaleStep(state: ScaleState, op: ScaleOp): ScaleState | null {
  const xk = X_KEY[op.side];
  const ck = C_KEY[op.side];
  switch (op.kind) {
    case 'addConst': {
      const next = state[ck] + op.amount;
      return next < -20 || next > 60 ? null : { ...state, [ck]: next };
    }
    case 'addX': {
      const next = state[xk] + op.amount;
      return next < 0 || next > 9 ? null : { ...state, [xk]: next };
    }
    case 'divide':
      if (state[xk] % op.divisor !== 0 || state[ck] % op.divisor !== 0) return null;
      return { ...state, [xk]: state[xk] / op.divisor, [ck]: state[ck] / op.divisor };
  }
}

export function panWeights(state: ScaleState, x: number): { left: number; right: number } {
  return { left: state.leftX * x + state.leftConst, right: state.rightX * x + state.rightConst };
}

/** Solved when the pans balance and one pan holds a single x box and nothing else. */
export function isScaleSolved(state: ScaleState, x: number): { solved: boolean; value: number | null } {
  const w = panWeights(state, x);
  if (w.left !== w.right) return { solved: false, value: null };
  if (state.leftX === 1 && state.leftConst === 0 && state.rightX === 0) return { solved: true, value: state.rightConst };
  if (state.rightX === 1 && state.rightConst === 0 && state.leftX === 0) return { solved: true, value: state.leftConst };
  return { solved: false, value: null };
}

// --- Reaction Recipe Balancer (Chemistry & Bio) ---

export interface MoleculeSpec {
  formula: string;
  atoms: Record<string, number>;
}

export interface ChemReaction {
  id: string;
  title: string;
  note: string;
  reactants: MoleculeSpec[];
  products: MoleculeSpec[];
}

export const CHEM_REACTIONS: ChemReaction[] = [
  {
    id: 'water',
    title: 'Making Water (H2 + O2 → H2O)',
    note: 'Used in fuel cells and biology.',
    reactants: [
      { formula: 'H2', atoms: { H: 2 } },
      { formula: 'O2', atoms: { O: 2 } },
    ],
    products: [{ formula: 'H2O', atoms: { H: 2, O: 1 } }],
  },
  {
    id: 'ammonia',
    title: 'Fertiliser for Crops (N2 + H2 → NH3)',
    note: 'Urea and fertiliser factories in Pakistan start from ammonia.',
    reactants: [
      { formula: 'N2', atoms: { N: 2 } },
      { formula: 'H2', atoms: { H: 2 } },
    ],
    products: [{ formula: 'NH3', atoms: { N: 1, H: 3 } }],
  },
  {
    id: 'magnesium',
    title: 'Bright White Flame (Mg + O2 → MgO)',
    note: 'Magnesium burns with the white light used in flares.',
    reactants: [
      { formula: 'Mg', atoms: { Mg: 1 } },
      { formula: 'O2', atoms: { O: 2 } },
    ],
    products: [{ formula: 'MgO', atoms: { Mg: 1, O: 1 } }],
  },
  {
    id: 'salt',
    title: 'Making Table Salt (Na + Cl2 → NaCl)',
    note: 'Salt from the Khewra mine is mostly sodium chloride.',
    reactants: [
      { formula: 'Na', atoms: { Na: 1 } },
      { formula: 'Cl2', atoms: { Cl: 2 } },
    ],
    products: [{ formula: 'NaCl', atoms: { Na: 1, Cl: 1 } }],
  },
  {
    id: 'methane',
    title: 'Stove Gas Burning (CH4 + O2 → CO2 + H2O)',
    note: 'Natural gas combustion in Pakistani homes.',
    reactants: [
      { formula: 'CH4', atoms: { C: 1, H: 4 } },
      { formula: 'O2', atoms: { O: 2 } },
    ],
    products: [
      { formula: 'CO2', atoms: { C: 1, O: 2 } },
      { formula: 'H2O', atoms: { H: 2, O: 1 } },
    ],
  },
  {
    id: 'rust',
    title: 'Rust on a Gate (Fe + O2 → Fe2O3)',
    note: 'Iron gates rust in the monsoon. Paint keeps the oxygen away.',
    reactants: [
      { formula: 'Fe', atoms: { Fe: 1 } },
      { formula: 'O2', atoms: { O: 2 } },
    ],
    products: [{ formula: 'Fe2O3', atoms: { Fe: 2, O: 3 } }],
  },
];

export function countReactionAtoms(
  reaction: ChemReaction,
  reactantCounts: number[],
  productCounts: number[],
): { left: Record<string, number>; right: Record<string, number> } {
  const left: Record<string, number> = {};
  const right: Record<string, number> = {};

  reaction.reactants.forEach((mol, idx) => {
    const mult = reactantCounts[idx] ?? 0;
    for (const [el, n] of Object.entries(mol.atoms)) {
      left[el] = (left[el] ?? 0) + n * mult;
    }
  });

  reaction.products.forEach((mol, idx) => {
    const mult = productCounts[idx] ?? 0;
    for (const [el, n] of Object.entries(mol.atoms)) {
      right[el] = (right[el] ?? 0) + n * mult;
    }
  });

  return { left, right };
}

export function isReactionBalanced(counts: { left: Record<string, number>; right: Record<string, number> }): boolean {
  const elements = new Set([...Object.keys(counts.left), ...Object.keys(counts.right)]);
  if (elements.size === 0) return false;
  for (const el of elements) {
    const l = counts.left[el] ?? 0;
    const r = counts.right[el] ?? 0;
    if (l === 0 || l !== r) return false;
  }
  return true;
}
