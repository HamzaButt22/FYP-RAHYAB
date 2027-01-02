// TC-SEC-11: a "forgot password" link works once. Opened again it says so at once, without asking for a password.
// Runs last (file name order): it changes the password of a seeded test account.
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { DASHBOARD, seed } from './support';

const MAILPIT = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';

test('TC-SEC-11 a forgotten password link works once, and says so when it is opened again', async ({ page, request }) => {
  const email = seed().pages.researcher.email;
  const sent = async () => (await (await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email} subject:"Reset your Rahyaab password"`)}`)).json()).messages as { ID: string }[];
  const before = (await sent()).length;

  await page.goto(DASHBOARD);
  await page.getByRole('button', { name: /forg/i }).click();
  await page.getByLabel(/email/i).fill(email);
  await page.locator('form button[type=submit]').click();
  await expect.poll(async () => (await sent()).length, { timeout: 15_000 }).toBeGreaterThan(before);
  const mail = await (await request.get(`${MAILPIT}/api/v1/message/${(await sent())[0].ID}`)).json();
  const link = /https?:\/\/\S+\/reset#token=[0-9A-Za-z]{22}/.exec(mail.Text as string)![0];

  const password = randomBytes(12).toString('hex');
  await page.goto(link);
  await page.getByLabel('New password').fill(password);
  await page.getByLabel('Type it again').fill(password);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Your password is saved.')).toBeVisible();

  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.getByRole('alert')).toContainText('already used');
  await expect(page.getByLabel('New password')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ask for a new link' })).toBeVisible();
});
