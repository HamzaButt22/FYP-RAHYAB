// School admin pages in a real browser, signed in once (the two-step code is set up on the first sign-in):
// - the school Plan page (D-13, FR-107, TC-LIC-03): the seeded pilot licence with no seat limit, the end date,
//   days left and the "ends soon" note (the seed's pilot ends in 30 days);
// - Courses for your students (D-14, FR-115, TC-SCOURSE-01/03): a plain-http link is stopped, then a course for
//   ICS with an https link is added and listed with its path and "All classes".
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { DASHBOARD, pathNames, seed, seriousA11yProblems, totp } from './support';

test.describe.configure({ mode: 'serial' });
let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  const { head } = seed();
  context = await browser.newContext();
  page = await context.newPage();
  await page.goto(DASHBOARD);
  await page.getByLabel('Work email').fill(head.email);
  await page.getByLabel('Password').fill(head.password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Show my setup key' }).click();
  const key = (await page.locator('code').first().innerText()).replace(/\s/g, '');
  await page.getByLabel('6-digit code').fill(totp(key));
  await page.getByRole('button', { name: 'Verify' }).click();
});

test.afterAll(async () => {
  await context.close();
});

test('TC-LIC-03 a school admin sees the plan, seats and end date', async () => {
  await page.getByRole('link', { name: 'Plan' }).click();
  await expect(page.getByRole('heading', { name: "Your school's plan" })).toBeVisible();
  await expect(page.getByText('Pilot', { exact: true })).toBeVisible();
  await expect(page.getByText(/students with family OK\. No seat limit\./)).toBeVisible();
  await expect(page.getByText(/^(29|30) days left$/)).toBeVisible();
  await expect(page.getByText('Your plan ends soon.', { exact: false })).toBeVisible();
  await expect(page.getByText('A seat is used only when', { exact: false })).toBeVisible();
  expect(await seriousA11yProblems(page)).toEqual([]);
  await page.screenshot({ path: 'test-results/plan-page.png', fullPage: true });
});

test('TC-SCOURSE-01 a school admin adds a course for their students', async () => {
  await page.getByRole('link', { name: 'Courses for students' }).click();
  await expect(page.getByRole('heading', { name: 'Courses for your students' })).toBeVisible();
  await expect(page.getByText('No courses yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Add a course' }).click();

  await page.getByLabel('Course name').fill('Saturday robotics club');
  await page.getByLabel('Who runs it').fill('Our school lab');
  await page.getByLabel('What students do', { exact: false }).fill('Build and code small robots.');
  await page.getByLabel('Link (optional)').fill('http://example.org/robotics');
  await page.getByLabel('Where', { exact: true }).selectOption('physical');
  await page.getByLabel('Cost for students', { exact: true }).selectOption('school_paid');
  const ics = pathNames().ics;
  await page.getByRole('checkbox', { name: ics, exact: true }).first().check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Use a full link that starts with https://')).toBeVisible();

  await page.getByLabel('Link (optional)').fill('https://example.org/robotics?utm_source=flyer');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saturday robotics club was added.')).toBeVisible();
  const row = page.getByRole('row', { name: /Saturday robotics club/ });
  await expect(row).toContainText(ics);
  await expect(row).toContainText('All classes');
  await expect(row).toContainText('Paid by the school');
  expect(await seriousA11yProblems(page)).toEqual([]);
  await page.screenshot({ path: 'test-results/school-courses-page.png', fullPage: true });
});
