// TC-VAL-13: every place that takes an email shows a pop-up for one that is not valid or that someone else uses,
// and sends nothing. The server's answers are made up here; its own rules are tested in backend/api/tests.
import { expect, test, type Page } from '@playwright/test';

import { DASHBOARD } from './support';

const BAD = ['12212,com', 'go@go,com', 'go@go', '12212.com'];
const CLASS = '00000000-0000-4000-8000-000000000001';
const STUDENT = '00000000-0000-4000-8000-000000000002';
const enrolled = {
  student_id: STUDENT, name: 'Amna Testwala', roll_number: '1', nickname: 'Amna', joined_at: '2027-01-02T08:00:00Z', consent: 'not_asked', consent_method: null,
  request_id: null, requested_at: null, responded_at: null, link_expires_at: null, message: null, contact_relation: null, email_hint: null,
};

/** Answers the pages without a server and keeps every address that was really sent. */
async function pretend(page: Page, role: string | null): Promise<string[]> {
  const sent: string[] = [];
  const me = role && { email: 'head@example.test', role, school_id: CLASS, csrf_token: 'x' };
  const klass = { id: CLASS, grade: 9, section: 'A', name: '9-A', code_expires_at: '2027-12-01T00:00:00Z', code_live: true, active: true, enrolled: 1, teachers: [] };
  const answers: Record<string, unknown> = {
    '/auth/staff/me': me,
    '/admin/school': { id: CLASS, name: 'Test School', teachers_create_classes: true },
    '/admin/staff': [],
    '/admin/classes': [klass],
    '/dash/options': { can_create_class: true, display_name: 'Head', channels: [{ channel: 'email', configured: true, test_only: true }] },
    [`/dash/classes/${CLASS}/students`]: { class_id: CLASS, class_name: '9-A', students: [enrolled], counts: { not_asked: 1 } },
    '/dash/classes': [{ ...klass, class_id: CLASS, students: 1, consented: 0 }],
    '/dash/flags': [],
  };
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/v1/, '');
    const headers = { 'access-control-allow-origin': new URL(DASHBOARD).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*, content-type, x-csrf-token', 'access-control-allow-methods': '*, PUT, PATCH, DELETE' };
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (method !== 'GET') {
      sent.push((route.request().postDataJSON() as { email: string }).email);
      const taken = path.endsWith('/contact')
        ? { status: 422, json: { code: 'validation_error', errors: [{ field: 'email', code: 'taken' }] } }
        : { status: 409, json: { code: 'email_taken' } };
      return route.fulfill({ ...taken, headers });
    }
    const json = answers[path];
    return json ? route.fulfill({ json, headers }) : route.fulfill({ status: path === '/auth/staff/me' ? 401 : 404, json: {}, headers });
  });
  return sent;
}

async function refused(page: Page, text: RegExp) {
  const popup = page.getByRole('alertdialog', { name: 'Check the email address' });
  await expect(popup).toContainText(text);
  await popup.getByRole('button', { name: 'OK' }).click();
  await expect(popup).toHaveCount(0);
}

test('TC-VAL-13 sign-in and forgotten password refuse a wrong address with a pop-up', async ({ page }) => {
  const sent = await pretend(page, null);
  await page.goto(DASHBOARD);
  for (const bad of BAD) {
    await page.getByLabel('Work email').fill(bad);
    await page.locator('form button[type=submit]').click();
    await refused(page, /not valid/);
  }
  await page.getByRole('button', { name: /forg/i }).click();
  for (const bad of BAD) {
    await page.getByLabel('Work email').fill(bad);
    await page.locator('form button[type=submit]').click();
    await refused(page, /not valid/);
  }
  expect(sent).toEqual([]);
});

test('TC-VAL-13 an invite refuses a wrong address and one that is already used', async ({ page }) => {
  const sent = await pretend(page, 'school_admin');
  await page.goto(`${DASHBOARD}/#/school/invite`);
  const submit = page.locator('form:has(#invite-email) button[type=submit]');
  for (const bad of BAD) {
    await page.locator('#invite-email').fill(bad);
    await submit.click();
    await refused(page, /not valid/);
  }
  expect(sent).toEqual([]);
  await page.locator('#invite-email').fill('someone@example.pk');
  await submit.click();
  await refused(page, /already uses/);
  expect(sent).toEqual(['someone@example.pk']);
});

test('TC-VAL-13 a parent email refuses a wrong address and one that is already used', async ({ page }) => {
  const sent = await pretend(page, 'teacher');
  await page.goto(`${DASHBOARD}/#/class/${CLASS}/students`);
  await page.getByRole('button', { name: 'Add email: Amna Testwala' }).click();
  const box = page.getByLabel("Parent's email", { exact: true });
  for (const bad of BAD) {
    await box.fill(bad);
    await page.getByRole('button', { name: 'Save email' }).click();
    await refused(page, /not valid/);
  }
  expect(sent).toEqual([]);
  await box.fill('someone@example.pk');
  await page.getByRole('button', { name: 'Save email' }).click();
  await refused(page, /already uses/);
  await page.screenshot({ path: 'test-results/email-popup-after.png' });
});
