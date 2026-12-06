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
  solution: number;
}

export type ScaleOp =
  | { kind: 'addConst'; amount: number }
  | { kind: 'addX'; amount: number }
  | { kind: 'divideBy'; divisor: number };

export const ALGEBRA_LEVELS: AlgebraLevel[] = [
  {
    id: 'alg-1',
    title: 'Level 1: Isolate the Mystery Box',
    equationLabel: '2x + 3 = 11',
    initial: { leftX: 2, leftConst: 3, rightX: 0, rightConst: 11 },
    solution: 4,
  },
  {
    id: 'alg-2',
    title: 'Level 2: Boxes on Both Pans',
    equationLabel: '3x + 2 = x + 10',
    initial: { leftX: 3, leftConst: 2, rightX: 1, rightConst: 10 },
    solution: 4,
  },
];

export function applyScaleStep(state: ScaleState, op: ScaleOp): ScaleState {
  switch (op.kind) {
    case 'addConst':
      return {
        ...state,
        leftConst: state.leftConst + op.amount,
        rightConst: state.rightConst + op.amount,
      };
    case 'addX':
      return {
        ...state,
        leftX: state.leftX + op.amount,
        rightX: state.rightX + op.amount,
      };
    case 'divideBy': {
      if (op.divisor <= 1) return state;
      const divisible =
        state.leftX % op.divisor === 0 &&
        state.leftConst % op.divisor === 0 &&
        state.rightX % op.divisor === 0 &&
        state.rightConst % op.divisor === 0;
      if (!divisible) return state;
      return {
        leftX: state.leftX / op.divisor,
        leftConst: state.leftConst / op.divisor,
        rightX: state.rightX / op.divisor,
        rightConst: state.rightConst / op.divisor,
      };
    }
  }
}

export function isScaleSolved(state: ScaleState): { solved: boolean; value: number | null } {
  if (state.leftX === 1 && state.leftConst === 0 && state.rightX === 0) {
    return { solved: true, value: state.rightConst };
  }
  if (state.rightX === 1 && state.rightConst === 0 && state.leftX === 0) {
    return { solved: true, value: state.leftConst };
  }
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
