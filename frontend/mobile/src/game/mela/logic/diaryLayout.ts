/**
 * Hudhud's diary question page (landscape, design units; the layout scales them by L.s). The five answer
 * circles used to sit in a row whose height laid out as 0 (each Tap's Pressable is flex: 1), so the flexible
 * spacer above took the whole page and the circles were drawn below its edge and cut off. The row now has
 * this explicit height, and the margins are a little tighter, so everything fits.
 */
export const DIARY = {
  pageHeight: 488,
  pad: 24,
  pill: 46,
  questionGap: 10,
  questionSize: 32,
  questionLh: 1.15,
  promptSize: 23,
  promptLh: 1.18,
  rowGap: 8,
  circleBase: 52,
  circleStep: 4,
  ring: 12,
  labelGap: 4,
  labelSize: 16,
  labelLh: 1.1,
} as const;

/** The tallest circle (with its highlight ring) plus a two-line label. */
export function diaryAnswerRowHeight(): number {
  const d = DIARY;
  return d.circleBase + 4 * d.circleStep + d.ring + d.labelGap + Math.ceil(d.labelSize * d.labelLh * 2);
}

export function diaryContentHeight(questionLines: number): number {
  const d = DIARY;
  return (
    2 * d.pad +
    d.pill +
    d.questionGap +
    Math.ceil(d.questionSize * d.questionLh * questionLines) +
    Math.ceil(d.promptSize * d.promptLh) +
    d.rowGap +
    diaryAnswerRowHeight()
  );
}
