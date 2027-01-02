// The staff dashboard (frontend/dashboard) in a real browser, against the API on :8000.
// A new teacher (made by tools/e2e_seed.py) signs in once, setting up the two-step code the way a person would,
// then the later tests use the same signed-in page. Runs in order (serial).
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { DASHBOARD, pathNames, scrollsSideways, seed, seriousA11yProblems, totp } from './support';

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  await context.close();
});

test('TC-DASH-13 a new teacher signs in with a password and sets up the two-step code', async () => {
  const { teacher } = seed();
  await page.goto(DASHBOARD);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Work email').fill(teacher.email);
  await page.getByLabel('Password').fill(teacher.password);
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Set up two-step sign-in' })).toBeVisible();
  await page.getByRole('button', { name: 'Show my QR code' }).click();
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  const key = (await page.locator('code').first().innerText()).replace(/\s/g, '');
  expect(key).toMatch(/^[A-Z2-7]{16,}$/);
  await page.getByLabel('6-digit code').fill(totp(key));
  await page.getByRole('button', { name: 'Verify' }).click();

  await expect(page.getByRole('heading', { name: 'Your classes' })).toBeVisible();
  await expect(page.getByText(`Signed in as ${teacher.email}`)).toBeVisible();

  // The session is a cookie the page's own code can never read (NFR-69, TC-SEC-17).
  const session = (await context.cookies(seed().api)).find((c) => c.name === '__Host-rahyaab_session');
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict', path: '/' });
  expect(await page.evaluate(() => document.cookie)).not.toContain('rahyaab_session');
});

test('TC-DASH-14 classes, the side menu and the roster show the seeded class with path names from streams.json', async () => {
  const { class: cls, students, forms } = seed();
  const names = pathNames();
  const card = page.getByRole('link', { name: new RegExp(`Class ${cls.name}`) });
  await expect(card).toContainText(`${students.length} students`);
  await card.click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Class ${cls.name}`);
  const roster = page.getByRole('table', { name: /Students in this class/ });
  for (const s of students) {
    const row = roster.getByRole('row').filter({ has: page.getByRole('link', { name: `Open ${s.name}` }) });
    await expect(row).toContainText('Week 4 of 4');
    await expect(row).toContainText(names[s.ranked[0]]); // the same name as the app and the parent page
  }
  expect(await roster.innerText()).not.toMatch(/\b0\.\d+\b/); // never a numeric fit (FR-54)

  // The pages of the class are in the side menu, under Classes.
  const menu = page.getByRole('navigation', { name: 'Dashboard' });
  const pages = menu.getByRole('group', { name: 'Pages of this class' });
  await expect(pages.getByRole('link')).toHaveText(['Class list', 'Students and consent form', 'Game progress', 'Results', 'Code and settings', 'Paper forms']);
  await expect(pages.getByRole('link', { name: 'Class list' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('main').getByRole('navigation')).toHaveCount(0);
  await page.getByRole('link', { name: 'Paper forms' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Consent forms · Class ${cls.name}`);
  const table = page.getByRole('table', { name: /consent forms printed for this class/ });
  for (const [i, serial] of forms.claimed.entries()) {
    const row = table.getByRole('row').filter({ hasText: serial });
    await expect(row).toContainText('Student joined');
    await expect(row).toContainText(students[i].name);
  }
  for (const serial of forms.printed) {
    await expect(table.getByRole('button', { name: `Record form ${serial}` })).toBeVisible();
  }

  await pages.getByRole('link', { name: 'Students and consent form' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Students and consent form');

  // At 1440 px the whole consent table fits without a sideways scroll.
  await page.setViewportSize({ width: 1440, height: 900 });
  const overflow = await page.locator('.table-scroll').first().evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('TC-A11Y-08 axe-core finds no serious problems on sign-in, classes, roster and consent', async ({ browser }) => {
  const { class: cls } = seed();
  const problems: Record<string, string[]> = {};
  for (const [name, hash, heading] of [
    ['classes', '#/classes', 'Your classes'],
    ['roster', `#/class/${cls.id}`, `Class ${cls.name}`],
    ['consent', `#/class/${cls.id}/students`, 'Students and consent form'],
    ['forms', `#/class/${cls.id}/forms`, `Consent forms · Class ${cls.name}`],
    ['missing', '#/nothing-here', "We can't find that page"],
  ] as const) {
    await page.goto(`${DASHBOARD}/${hash}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await page.locator('table, .class-card, .scene').first().waitFor(); // the classes page is cards, the others tables
    problems[name] = await seriousA11yProblems(page);
  }

  const fresh = await browser.newContext(); // signed out
  const signIn = await fresh.newPage();
  await signIn.goto(DASHBOARD);
  await expect(signIn.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  problems['sign-in'] = await seriousA11yProblems(signIn);
  await signIn.setViewportSize({ width: 375, height: 700 });
  expect(await scrollsSideways(signIn)).toBe(false);
  await fresh.close();

  expect(problems).toEqual({ classes: [], roster: [], consent: [], forms: [], missing: [], 'sign-in': [] });
});

test('TC-RES-01 a teacher ranks blinded profiles on the panel page (FR-79, D-08)', async () => {
  await page.getByRole('link', { name: 'Panel labelling' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Panel labelling');
  await expect(page.getByText('These are practice profiles')).toBeVisible(); // the synthetic set says so
  await expect(page.getByText('Profile 1 of 150')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Profile (no name, no gender)' })).toBeVisible();

  const places = [page.getByLabel('1st choice'), page.getByLabel('2nd choice'), page.getByLabel('3rd choice')];
  const options = (await places[0].locator('option').allInnerTexts()).slice(1); // after "Choose a path"
  await places[0].selectOption({ label: options[0] });
  await places[1].selectOption({ label: options[0] });
  await places[2].selectOption({ label: options[1] });
  await page.getByRole('button', { name: 'Save and next' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose three different paths.');

  await places[1].selectOption({ label: options[2] });
  await page.getByRole('button', { name: 'Save and next' }).click();
  await expect(page.getByText('Profile 2 of 150')).toBeVisible();
  expect(await seriousA11yProblems(page)).toEqual([]);

  await page.getByRole('button', { name: 'Previous' }).click(); // the saved ranking comes back
  await expect(places[1]).toHaveValue(/.+/);
  await expect(page.getByText('Saved. Saving again replaces your ranking.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Profile 2 of 150')).toBeVisible(); // opens at the first profile not ranked
});

test('the name students see is locked until Edit, and locked again after Save', async () => {
  await page.goto(`${DASHBOARD}/#/classes`);
  const box = page.getByLabel('Your name, as students see it');
  for (const name of ['Ms Testwala', 'Sana Testwala']) {
    await expect(box).toBeDisabled();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(box).toBeFocused();
    await box.fill(name);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Name saved.')).toBeVisible();
    await expect(box).toBeDisabled();
    await expect(box).toHaveValue(name);
  }
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await box.fill('Not this');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(box).toHaveValue('Sana Testwala');
  await page.reload();
  await expect(box).toHaveValue('Sana Testwala');
});

test('sending the form without a parent email says what is missing, and nothing is sent', async () => {
  const { class: cls, waiting } = seed();
  await page.goto(`${DASHBOARD}/#/class/${cls.id}/students`);
  const row = page.getByRole('row').filter({ hasText: waiting.name });
  await expect(row).toContainText('Email missing');
  await row.getByRole('button', { name: /^Send again/ }).click();
  await expect(page.getByRole('alert')).toContainText(`The parent's email address is missing for ${waiting.name}.`);
  await expect(page.getByRole('heading', { name: `Parent's email for ${waiting.name}` })).toBeVisible();
  await page.getByRole('button', { name: 'Save email' }).click();
  const popup = page.getByRole('alertdialog');
  await expect(popup).toContainText('The email address is missing.');
  await popup.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('form', { name: /Parent's email/ }).getByRole('alert')).toContainText('The email address is missing.'); // stays under the box
  expect(await seriousA11yProblems(page)).toEqual([]);
  await page.screenshot({ path: 'test-results/email-missing.png', fullPage: true });
});
