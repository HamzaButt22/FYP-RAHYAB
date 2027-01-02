// TC-JOURNEY-01: one class from its code to the parent's report, on the running API, worker and dashboard.
// The teacher and the parent use real browser pages. The student's phone is played by phone.ts with the app's own
// HTTP calls. Messages are read from the worker's log (MAIL_TRANSPORT=log): this proves the queue, the links and
// the codes, not that an email provider delivers.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { messages, nextMessage, Phone, uuid7 } from './phone';
import { DASHBOARD, pathNames, scrollsSideways, seed, seriousA11yProblems, signInFirstTime } from './support';

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000);

const SECTION = 'J1';
const AMNA = 'Amna Testwala';
const BILAL = 'Bilal Testwala';
const INCOMPLETE = 'Your activities are not completed yet. Complete the remaining games to receive your recommendation.';

let head: BrowserContext;
let teacher: BrowserContext;
let parent: BrowserContext;
let page: Page; // the teacher's
let code = '';
let classUrl = '';
let consentLink = '';
let reportLink = '';
const amna = new Phone();
const bilal = new Phone();

const row = (name: string) => page.getByRole('row').filter({ hasText: name });
/** At 1440 px the whole table fits: names are never scrolled out of view. */
const tableOverflow = () => page.locator('.table-scroll').first().evaluate((el) => el.scrollWidth - el.clientWidth);
const open = (tab: string) => page.getByRole('group', { name: 'Pages of this class' }).getByRole('link', { name: tab }).click();

async function enterCode(p: Page, link: string): Promise<void> {
  await p.goto(link);
  const before = messages('code').length;
  await p.getByRole('button', { name: /code to/ }).first().click();
  await p.getByLabel('Your 6-digit code').fill(await nextMessage('code', before));
  await p.getByRole('button', { name: 'Continue' }).click();
}

test.beforeAll(async ({ browser }) => {
  head = await browser.newContext();
  teacher = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  parent = await browser.newContext({ viewport: { width: 320, height: 640 } }); // a small phone
  page = await teacher.newPage();
});
test.afterAll(async () => {
  for (const c of [head, teacher, parent]) await c.close();
});

test('TC-JOURNEY-01 the school admin makes a class with one code and gives it to a teacher', async () => {
  const admin = await head.newPage();
  await signInFirstTime(admin, seed().journey.head);
  await admin.getByRole('link', { name: 'School and teachers' }).click();
  // Invite someone who is then removed: gone from the list, and their email is free again.
  const pages = admin.getByRole('group', { name: 'School pages' });
  for (let i = 0; i < 2; i += 1) {
    await pages.getByRole('link', { name: 'Invite someone' }).click();
    await expect(admin.getByLabel('Role').getByRole('option')).toHaveText(['Teacher', 'Counsellor', 'School admin']);
    await admin.getByLabel('Their work email').fill('leaver@e2e.example.test');
    await admin.getByRole('button', { name: 'Send invite' }).click();
    await expect(admin.getByText('Invite sent to leaver@e2e.example.test.', { exact: false })).toBeVisible();
    await pages.getByRole('link', { name: 'Teachers and staff' }).click();
    await admin.getByRole('button', { name: 'Remove leaver@e2e.example.test' }).click();
    const ask = admin.getByRole('alertdialog');
    await ask.getByRole('button', { name: 'No, go back' }).click();
    await admin.getByRole('button', { name: 'Remove leaver@e2e.example.test' }).click();
    if (i === 0) await admin.screenshot({ path: 'test-results/remove-teacher.png' });
    await ask.getByRole('button', { name: 'Yes, remove' }).click();
    await expect(admin.getByText('leaver@e2e.example.test was removed.')).toBeVisible();
    await expect(admin.getByRole('row').filter({ hasText: 'leaver@' })).toHaveCount(0);
  }
  await pages.getByRole('link', { name: 'Classes and codes' }).click();
  const form = admin.locator('form').filter({ has: admin.getByRole('heading', { name: 'Add a class' }) });
  // The last part of the page to load. Typing in the same few milliseconds as the form appears is lost; no person is that fast.
  await expect(admin.getByRole('checkbox', { name: 'Teachers may add their own classes' })).toBeVisible();
  await form.getByLabel('Class', { exact: true }).selectOption('9');
  await form.getByLabel('Section').fill(SECTION);
  await form.getByLabel(seed().journey.teacher.email).check();
  await form.getByRole('button', { name: 'Add class' }).click();
  await expect(admin.getByText(`Class code for 9-${SECTION}`)).toBeVisible();
  code = (await admin.locator('code.password').innerText()).trim();
  expect(code).toMatch(/^[A-Z0-9]{8}$/);
  expect(await seriousA11yProblems(admin)).toEqual([]);
});

test('TC-JOURNEY-01 the teacher sees the same code, and only their own class', async () => {
  await signInFirstTime(page, seed().journey.teacher);
  const card = page.getByRole('link', { name: new RegExp(`Class 9-${SECTION}`) });
  await expect(card).toBeVisible();
  await expect(page.getByRole('link', { name: /Class 9-E2E/ })).toHaveCount(0); // another teacher's class
  await card.click();
  await open('Code and settings');
  await page.getByRole('button', { name: 'Show the code' }).click();
  await expect(page.locator('code.password')).toHaveText(code);
  classUrl = page.url();
});

test('TC-JOURNEY-01 students join with the code; a switched-off class and a taken roll number are refused', async () => {
  const look = await amna.call('POST', '/auth/student/class-code', { class_code: code });
  expect(look.status).toBe(200);
  expect(JSON.stringify(look.body)).toContain('E2E Test School');

  const switchOff = page.getByLabel('Students can join with the code');
  await switchOff.click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
  expect((await amna.join(code, AMNA, '12')).status).toBe(403);
  await switchOff.click();
  await expect(switchOff).toBeChecked();

  expect((await amna.join(code, AMNA, '12')).status).toBe(201);
  const taken = await new Phone().join(code, BILAL, '12');
  expect([taken.status, taken.body.errors?.[0]?.field]).toEqual([422, 'roll_number']);
  expect((await bilal.join(code, BILAL, '13')).status).toBe(201);
  expect((await new Phone().join('ZZZZ9999', BILAL, '14')).status).toBe(404);

  await open('Students and consent form');
  await expect(row(AMNA)).toContainText('12');
  await expect(row(AMNA)).toContainText('Not asked yet');
  expect((await amna.progress(['valley-explorer', 1, 'in_progress'])).status).toBe(403); // nothing before the OK
});

test('TC-JOURNEY-01 the teacher saves the parent contact and asks; the page says that messages are in test mode', async () => {
  await expect(page.getByText('Test mode: parents do not receive emails.')).toBeVisible();
  for (const [name, email] of [[AMNA, 'amna-parent@example.test'], [BILAL, 'bilal-parent@example.test']]) {
    await page.getByRole('button', { name: `Add email: ${name}` }).click();
    await page.getByLabel("Parent's email", { exact: true }).fill(email);
    await page.getByRole('button', { name: 'Save email' }).click();
    await expect(page.getByText(`Email saved for ${name}.`)).toBeVisible();
  }
  const before = messages('consent').length;
  await page.getByRole('button', { name: `Send form: ${AMNA}` }).click();
  await page.getByRole('button', { name: 'Preview' }).click();
  expect(await seriousA11yProblems(page)).toEqual([]);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Forms sent: 1.')).toBeVisible();
  await expect(row(AMNA)).toContainText('Waiting');
  consentLink = await nextMessage('consent', before);
  expect(consentLink).not.toContain(amna.id);
});

test('TC-JOURNEY-01 the parent opens the emailed form on a small phone and approves; the teacher sees it without reloading', async () => {
  const p = await parent.newPage();
  await p.goto(consentLink);
  await expect(p.locator('dl.facts')).toContainText(AMNA);
  await expect(p.locator('dl.facts')).toContainText('12');
  expect(await seriousA11yProblems(p)).toEqual([]);
  expect(await scrollsSideways(p)).toBe(false);
  await p.screenshot({ path: 'test-results/parent-consent.png', fullPage: true });
  await p.getByLabel('Mother').check();
  await p.getByLabel(/parent or legal guardian/).check();
  await p.getByRole('button', { name: 'Approve' }).click();
  await expect(p.getByRole('heading', { level: 1 })).toContainText('Your OK is saved');
  await expect(row(AMNA)).toContainText('Approved', { timeout: 20_000 }); // the list refreshes by itself
  expect(await tableOverflow()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/class-students.png', fullPage: true });
  expect((await p.goto(consentLink))?.status()).toBe(410);
});

test('TC-JOURNEY-01 games: progress, skip and restart reach the teacher, and unfinished games give no result', async () => {
  const restart = uuid7();
  expect((await amna.progress(['valley-explorer', 9, 'completed'], ['apna-mela', 7, 'in_progress'], ['naya-shehar', 20, 'skipped'])).status).toBe(200);
  const early = await amna.call('POST', '/results/compute');
  expect([early.status, early.body.code, early.body.detail ?? early.body.title]).toEqual([409, 'games_incomplete', INCOMPLETE]);

  await open('Game progress');
  await expect(row(AMNA)).toContainText('100%');
  await expect(row(AMNA)).toContainText('20%');
  await expect(row(AMNA)).toContainText('Skipped');
  await expect(row(BILAL)).toHaveCount(0); // no family OK yet
  await expect(page.getByText('1 more joined but their family has not said OK yet', { exact: false })).toBeVisible();
  expect(await seriousA11yProblems(page)).toEqual([]);
  expect(await tableOverflow()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/class-progress.png', fullPage: true });

  await amna.progress(['apna-mela', 0, 'not_started', restart]); // restart Apna Mela only
  const now = (await amna.call('GET', '/me/games')).body.games as { game_id: string; percent: number }[];
  expect(Object.fromEntries(now.map((g) => [g.game_id, g.percent]))).toEqual({ 'valley-explorer': 100, 'apna-mela': 0, 'naya-shehar': 16 });

  for (const game of ['valley-explorer', 'apna-mela', 'naya-shehar'] as const) await amna.play(game, 'IRCSEA');
  await amna.progress(['valley-explorer', 9, 'completed'], ['apna-mela', 35, 'completed', restart], ['naya-shehar', 118, 'completed']);
  await expect(row(AMNA).getByText('Completed')).toHaveCount(3, { timeout: 20_000 });
  const result = await amna.call('POST', '/results/compute');
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  expect(result.body.ranked).toHaveLength(3);
});

test('TC-JOURNEY-01 the teacher sees the result and shares it with the parent by a private link', async () => {
  await open('Results');
  await expect(row(AMNA)).toContainText('Not shared yet');
  const before = messages('report').length;
  await page.getByRole('button', { name: `See result: ${AMNA}` }).click();
  await expect(page.getByRole('heading', { name: 'What this is based on' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Courses to try' })).toBeVisible(); // the same sections the family reads
  expect(await seriousA11yProblems(page)).toEqual([]);
  await page.screenshot({ path: 'test-results/class-result-review.png', fullPage: true });
  expect(messages('report')).toHaveLength(before);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: `Share with parent: ${AMNA}` }).click(); // straight from the list
  expect(messages('report')).toHaveLength(before); // nothing goes out before the teacher says yes
  await page.screenshot({ path: 'test-results/class-results.png', fullPage: true });
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByText(/Shared\. The link for/)).toBeVisible();
  await expect(row(AMNA)).toContainText('Shared');
  reportLink = await nextMessage('report', before);

  const p = await parent.newPage();
  await enterCode(p, reportLink);
  await expect(p.getByRole('heading', { level: 1 })).toContainText(`Subject groups that could suit ${AMNA}`);
  await expect(p.locator('dl.facts')).toContainText('12');
  const top = (await amna.call('GET', '/results/latest')).body.ranked as { stream_id: string }[];
  const cards = p.locator('ol.paths > li');
  await expect(cards).toHaveCount(3);
  for (const [i, c] of top.entries()) await expect(cards.nth(i)).toContainText(pathNames()[c.stream_id]);
  for (const name of ['Related interests', 'Courses to try', 'What this is based on']) {
    await expect(p.getByRole('heading', { name })).toBeVisible();
  }
  expect(await seriousA11yProblems(p)).toEqual([]);
  expect(await scrollsSideways(p)).toBe(false);
  await p.screenshot({ path: 'test-results/parent-report.png', fullPage: true });
});

test('TC-JOURNEY-01 another phone with the same link still needs a code, and a stopped link is dead', async ({ browser }) => {
  const stranger = await browser.newContext();
  const s = await stranger.newPage();
  await s.goto(reportLink);
  await expect(s.getByRole('heading', { level: 1 })).toHaveText("First, let's check it's you");
  expect(await s.locator('body').innerText()).not.toContain('Amna');
  await page.getByRole('button', { name: `See result: ${AMNA}` }).click();
  await page.getByRole('button', { name: "Stop the parent's link" }).click();
  await expect(page.getByText(`The link for ${AMNA}'s parent no longer works.`)).toBeVisible();
  expect((await s.goto(reportLink))?.status()).toBe(410);
  await stranger.close();
});

test('TC-JOURNEY-01 with automatic sharing on, the next result goes out by itself; a parent can also say no', async () => {
  await open('Code and settings');
  await page.getByLabel('Share results automatically').click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
  await open('Students and consent form');
  const ask = async () => {
    const before = messages('consent').length;
    await page.getByRole('button', { name: `Send form: ${BILAL}` }).click();
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Forms sent: 1.')).toBeVisible();
    return nextMessage('consent', before);
  };
  const p = await (await parent.browser()!.newContext()).newPage();
  const answer = async (link: string, button: string) => {
    await p.goto(link);
    await p.getByLabel('Father').check();
    await p.getByLabel(/parent or legal guardian/).check();
    await p.getByRole('button', { name: button }).click();
  };
  await answer(await ask(), 'Reject');
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Your answer is saved: no');
  await expect(row(BILAL)).toContainText('Rejected', { timeout: 20_000 });
  expect((await bilal.progress(['valley-explorer', 9, 'completed'])).status).toBe(403);

  await page.waitForTimeout(1000);
  await answer(await ask(), 'Approve');
  await expect(row(BILAL)).toContainText('Approved', { timeout: 20_000 });
  for (const game of ['valley-explorer', 'apna-mela', 'naya-shehar'] as const) await bilal.play(game, 'SAECIR');
  await bilal.progress(['valley-explorer', 9, 'completed'], ['apna-mela', 35, 'completed'], ['naya-shehar', 118, 'completed']);
  const before = messages('report').length;
  expect((await bilal.call('POST', '/results/compute')).status).toBe(200);
  await nextMessage('report', before);
  await open('Results');
  await expect(row(BILAL)).toContainText('Shared automatically');
  await p.context().close();
});

test('TC-JOURNEY-01 a new code stops the old one; signed out, the class pages are closed', async ({ browser }) => {
  await page.goto(classUrl);
  await page.getByRole('button', { name: 'New code' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.locator('code.password')).not.toHaveText(code);
  expect((await new Phone().join(code, 'Late Testwala', '40')).status).toBe(404);
  const out = await browser.newContext();
  const o = await out.newPage();
  await o.goto(`${DASHBOARD}/${new URL(classUrl).hash}`);
  await expect(o.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await out.close();
});
