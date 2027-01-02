// Opens every page of the dashboard as each role, on a computer and on a phone, and listens for faults nobody would
// report: a script error, a failed request, a page that scrolls sideways, or "undefined" in the text. Then the same
// pages with the server failing and unreachable: each must say so and offer a way on, never stay blank.
import { expect, test, type Page } from '@playwright/test';

import { DASHBOARD, scrollsSideways, seed, signInFirstTime } from './support';

type Role = 'teacher' | 'head' | 'researcher';
const NOBODY = '00000000-0000-4000-8000-000000000000';

function pagesOf(role: Role, studentId: string): string[] {
  const id = seed().class.id;
  if (role === 'researcher') return ['#/research', '#/classes', `#/class/${id}`];
  const cls = [`#/class/${id}`, ...['students', 'progress', 'results', 'forms', 'settings'].map((p) => `#/class/${id}/${p}`)];
  const both = ['#/classes', ...cls, `#/student/${studentId}?class=${id}`, '#/school', '#/nothing-here'];
  return role === 'head' ? [...both, '#/school/invite', '#/school/classes', '#/plan', '#/courses'] : [...both, '#/plan', '#/panel', '#/research'];
}

/** Everything the browser complains about while `page` is used. */
function listen(page: Page): string[] {
  const faults: string[] = [];
  page.on('pageerror', (e) => faults.push(`script error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) faults.push(`console: ${m.text()}`);
  });
  page.on('response', (r) => {
    // 401 on /me is the signed-out check; anything else here is a request the page should not have made
    if (r.status() >= 400 && !r.url().endsWith('/auth/staff/me')) faults.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  return faults;
}

async function open(page: Page, hash: string): Promise<string> {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  return page.locator('body').innerText();
}

for (const role of ['teacher', 'head', 'researcher'] as const) {
  test(`every page opens for the ${role}, and says so when the server fails`, async ({ page }) => {
    test.setTimeout(120_000);
    await signInFirstTime(page, seed().pages[role]);
    await expect(page.getByText('Signed in as')).toBeVisible();
    let student = NOBODY;
    if (role !== 'researcher') {
      await open(page, `#/class/${seed().class.id}`);
      const href = await page.getByRole('link', { name: /^Open / }).first().getAttribute('href');
      student = /student\/([0-9a-f-]{36})/.exec(href ?? '')?.[1] ?? NOBODY;
      expect(student).not.toBe(NOBODY);
    }
    const hashes = pagesOf(role, student);
    const faults = listen(page);
    const wrong: string[] = [];

    for (const size of [{ width: 1280, height: 800 }, { width: 360, height: 740 }]) {
      await page.setViewportSize(size);
      for (const hash of hashes) {
        const text = await open(page, hash);
        // The address says whose side it is, whatever link was opened (a page that does not exist keeps its own).
        const address = new URL(page.url()).hash;
        const side = { teacher: '#/teacher/', head: '#/admin/', researcher: '#/research' }[role];
        if (hash !== '#/nothing-here' && !address.startsWith(side)) wrong.push(`${hash} at ${size.width}: address is ${address}`);
        if (/\b(undefined|NaN)\b|\[object|\{\w+\}|went wrong/.test(text)) wrong.push(`${hash} at ${size.width}: odd text`);
        if (await scrollsSideways(page)) wrong.push(`${hash} at ${size.width}: scrolls sideways`);
        for (const f of faults.splice(0)) wrong.push(`${hash}: ${f}`);
      }
    }
    expect(wrong).toEqual([]);

    // The server answers with an error, then not at all.
    page.removeAllListeners('response');
    for (const failure of ['error', 'offline'] as const) {
      await page.route(`${seed().api}/**`, (route) => (failure === 'error' ? route.fulfill({ status: 500, body: 'x' }) : route.abort()));
      for (const hash of hashes) {
        await page.evaluate((h) => (window.location.hash = h), hash);
        await page.waitForTimeout(400);
        const text = await page.locator('main').innerText();
        if (text.trim().length < 20 || /^Loading/m.test(text)) wrong.push(`${hash}, ${failure}: blank or still loading: ${text.slice(0, 80)}`);
        for (const f of faults.splice(0)) wrong.push(`${hash}, ${failure}: ${f}`);
      }
      await page.unroute(`${seed().api}/**`);
    }
    expect(wrong).toEqual([]);

    // A class and a student that do not exist.
    for (const hash of role === 'researcher' ? [] : [`#/class/${NOBODY}`, `#/class/${NOBODY}/results`, `#/student/${NOBODY}`]) {
      await page.evaluate((h) => (window.location.hash = h), hash);
      await page.waitForTimeout(500);
      const text = await page.locator('main').innerText();
      if (text.trim().length < 20 || /^Loading/m.test(text)) wrong.push(`${hash}: blank or still loading`);
      for (const f of faults.splice(0)) wrong.push(`${hash}: ${f}`);
    }
    expect(wrong).toEqual([]);
  });
}
