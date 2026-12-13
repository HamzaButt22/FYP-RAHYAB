import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DIARY, diaryAnswerRowHeight, diaryContentHeight } from './diaryLayout.ts';

test('TC-GAME-MELA-01 the five answer circles and their labels fit inside the diary page (landscape)', () => {
  // The question page is 488 design units tall (Gameplay.tsx Diary); everything must fit, with the
  // longest question (3 lines) and two-line labels such as "Not at all true".
  assert.ok(diaryContentHeight(3) <= DIARY.pageHeight, `content ${diaryContentHeight(3)} > page ${DIARY.pageHeight}`);
});

test('TC-GAME-MELA-01 the answer row has a real height (the cause of the cut-off: it used to lay out as 0)', () => {
  const biggest = DIARY.circleBase + 4 * DIARY.circleStep + DIARY.ring;
  assert.ok(diaryAnswerRowHeight() >= biggest + DIARY.labelSize * DIARY.labelLh * 2);
});
