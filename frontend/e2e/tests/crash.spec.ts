// A page of the dashboard that fails while drawing shows what to do, never a white window (CrashGuard.tsx).
import { expect, test } from '@playwright/test';

import { DASHBOARD, scrollsSideways, seriousA11yProblems } from './support';

test('a page that fails shows a message, and "Load again" brings the dashboard back', async ({ page }) => {
  await page.route('**/src/AuthScreens.tsx*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: 'const F = () => { throw new Error("planned test fault"); }; export { F as Forgot, F as ResetPassword, F as SignIn, F as TwoStep };',
    }),
  );
  await page.goto(DASHBOARD);
  await expect(page.getByRole('heading', { name: 'Something went wrong on this page' })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
  expect(await seriousA11yProblems(page)).toEqual([]);

  await page.unroute('**/src/AuthScreens.tsx*');
  await page.getByRole('button', { name: 'Load again' }).click();
  await expect(page.getByLabel(/email/i).first()).toBeVisible();
});
