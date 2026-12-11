// The family OK page (P-02) in a real browser: GET and POST /c/<token> on the API (routers/parent.py), for a
// student who joined on their own (FR-03, FR-05 c). The API tests (test_individual_api.py) check the stored
// consent; these check what a parent sees, that the form works with and without a mistake, and accessibility.
import { expect, test } from '@playwright/test';

import { scrollsSideways, seed, seriousA11yProblems } from './support';

test('TC-IND-03 the family OK page fits a 320 px phone with no serious accessibility problems', async ({ browser }) => {
  // Runs first: opening the page records nothing and does not use the link up.
  const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const page = await context.newPage();
  await page.goto(seed().alone.family_url);
  await expect(page.getByRole('button', { name: 'Yes, I agree' })).toBeVisible();
  expect(await seriousA11yProblems(page)).toEqual([]);
  expect(await scrollsSideways(page)).toBe(false);
  await context.close();
});

test('TC-IND-03 a parent reads the notice, fixes a mistake and says yes once', async ({ page }) => {
  const { nickname, family_url } = seed().alone;
  const answer = await page.goto(family_url);
  expect(answer?.status()).toBe(200);
  await expect(page).toHaveTitle('Family OK · Rahyaab');
  // The link preview never names the child.
  expect(await page.locator('meta[property="og:title"]').getAttribute('content')).not.toContain(nickname);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${nickname} is asking for your OK to use Rahyaab`);
  await expect(page.locator('main')).toContainText('We never ask for their real name, phone number, email or photo.');
  expect(await seriousA11yProblems(page)).toEqual([]);

  // Yes without the guardian statement: the page says what to fix, and the link still works.
  await page.getByLabel('Mother').check();
  await page.getByRole('button', { name: 'Yes, I agree' }).click();
  await expect(page.getByRole('alert')).toContainText('parent or legal guardian');
  expect(await seriousA11yProblems(page)).toEqual([]);

  await page.getByLabel('Mother').check();
  await page.getByLabel("I am this student's parent or legal guardian.").check();
  await page.getByRole('button', { name: 'Yes, I agree' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Thank you');

  // Used up: the same link now shows the neutral gone page.
  const again = await page.goto(family_url);
  expect(again?.status()).toBe(410);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This link is no longer active');
});
