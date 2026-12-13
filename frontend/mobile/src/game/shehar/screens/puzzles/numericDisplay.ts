/**
 * What the number puzzle's answer box shows. Once the puzzle is solved (or the answer is revealed) the box
 * shows the answer itself: the keypad clears what was typed after Check, and the box used to fall back to
 * the unit alone ("chairs" instead of "15 chairs"). The unit shows only next to a number.
 */
export interface NumericDisplay {
  value: string; // formatted with thousands separators; '' when nothing is typed yet
  before: string | null; // the "Rs" prefix
  after: string | null; // any other unit, after the number
}

export function numericDisplay(
  puzzle: { answer: number; unit?: string },
  typed: string,
  state: { reveal: boolean; solved: boolean },
): NumericDisplay {
  const raw = state.reveal || state.solved ? String(puzzle.answer) : typed;
  const value = raw ? Number(raw).toLocaleString('en-US') : '';
  const unit = value ? puzzle.unit ?? null : null;
  return { value, before: unit === 'Rs' ? 'Rs' : null, after: unit && unit !== 'Rs' ? unit : null };
}
