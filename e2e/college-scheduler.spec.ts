import { expect, panel, test, toggleButton } from './fixtures';
import { TERM_CODE, URLS } from './helpers/data';
import { E2E_ACCESS_TOKEN } from './helpers/mocks';

// Sign-in cookies are set on the old address: aggiesbp.com needs an optional permission (D-020).
const OLD_SITE = 'https://aggieschedulebuilderplus.vercel.app';

test.describe('College Scheduler: course sections page', () => {
  test('shows the AggieSB+ button and a panel with professor ratings from the API', async ({ openPage, mocks }) => {
    const page = await openPage(URLS.sections);

    const button = toggleButton(page);
    await expect(button).toBeVisible();
    await expect(button).toHaveText(/AggieSB\+/);

    // Closed until clicked.
    await expect(panel(page)).toHaveClass(/collapsed/);
    await button.click();
    await expect(panel(page)).not.toHaveClass(/collapsed/);
    await expect(panel(page)).toBeInViewport();
    await expect(panel(page).locator('.prof-panel-title')).toHaveText('Course Professors');

    // One card per professor, with the ratings the (mocked) API returned.
    const cards = panel(page).locator('.prof-card');
    await expect(cards).toHaveCount(2);

    const rivera = cards.filter({ hasText: 'Jordan Rivera' });
    await expect(rivera.locator('.prof-name')).toHaveText('Jordan Rivera');
    await expect(rivera.locator('.prof-rating-scope').first()).toContainText('CSCE121');
    await expect(rivera.locator('.prof-rating-scope').first()).toContainText('4.4 / 5');
    await expect(rivera.locator('.prof-rating-scope').first()).toContainText('12 reviews');
    await expect(rivera.locator('.prof-rating-scope').nth(1)).toContainText('4.6 / 5');
    await expect(rivera.locator('.prof-summ-container')).toContainText('Lectures walk through every example');
    await expect(rivera.locator('.prof-grades-legend')).toContainText('A: 50%');

    // Links go to the AggieSB+ professor page and Rate My Professors.
    await expect(rivera.getByRole('link', { name: 'Professor', exact: true })).toHaveAttribute('href', /aggiesbp\.com\/professor\/prof-rivera\?.*utm_source=extension/);
    await expect(rivera.getByRole('link', { name: /Rate My Professors/ })).toHaveAttribute('href', 'https://www.ratemyprofessors.com/professor/123456');

    await expect(cards.filter({ hasText: 'Priya Natarajan' }).locator('.prof-rating-scope').nth(1)).toContainText('3.9 / 5');

    // The extension asked for exactly the course the page is on.
    expect(mocks.requests).toContain('GET https://api-aggiesbp.nitheeshk.com/sections/202711/course/CSCE121/professors/details?campus=College%20Station');
    expect(mocks.unmocked).toEqual([]);
  });

  test('the close button collapses the panel again', async ({ openPage }) => {
    const page = await openPage(URLS.sections);
    await toggleButton(page).click();
    await expect(panel(page)).not.toHaveClass(/collapsed/);
    await panel(page).locator('.prof-panel-close').click();
    await expect(panel(page)).toHaveClass(/collapsed/);
  });

  test('the Seat Alerts tab finds the sections on the page', async ({ openPage }) => {
    const page = await openPage(URLS.sections);
    await toggleButton(page).click();
    await panel(page).getByRole('button', { name: 'Seat Alerts' }).click();
    await expect(page.locator('#prof-sidebar-tab-alerts')).toBeVisible();
    // The full section is listed first and flagged.
    const rows = page.locator('#prof-sidebar-tab-alerts .aggiesbp-discovered-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('CSCE 121-501 (CRN 41201) · Full');
    await expect(rows.nth(1)).toContainText('CSCE 121-502 (CRN 41202)');
    // The full section also gets a button in the page's own table.
    await expect(page.locator('tr', { hasText: '41201' }).locator('.aggiesbp-inline-alert')).toHaveText('Add alert');
    await expect(page.locator('.aggiesbp-inline-alert')).toHaveCount(1);
  });
});

test.describe('College Scheduler: current schedule page', () => {
  test('shows Fit My Schedule and imports the schedule blocks into AggieSB+', async ({ context, openPage, mocks }) => {
    const page = await openPage(URLS.currentSchedule);

    await expect(toggleButton(page)).toBeVisible();
    await toggleButton(page).click();
    await expect(panel(page)).not.toHaveClass(/collapsed/);
    await expect(panel(page).locator('.prof-panel-title')).toHaveText('Fit My Schedule');

    const importButton = page.locator('#fit-import-btn');
    await expect(importButton).toBeVisible();
    await expect(importButton).toHaveText(/Import current schedule/);

    const opened = context.waitForEvent('page');
    await importButton.click();
    await expect(page.locator('#fit-import-status')).toHaveText('Imported 2 block(s). Opening Fit My Schedule...');

    // A new tab opens on AggieSB+ with the two meeting patterns read off the page.
    const fitPage = await opened;
    await expect(fitPage).toHaveURL(/aggiesbp\.com\/discover\/fit\?importSchedule=/);
    const url = new URL(fitPage.url());
    expect(url.searchParams.get('utm_source')).toBe('extension');
    expect(url.searchParams.get('utm_medium')).toBe('fit-import');
    expect(JSON.parse(url.searchParams.get('importSchedule') ?? '[]')).toEqual([
      { days: ['M', 'W', 'F'], start: '08:00', end: '08:50' },
      { days: ['T', 'R'], start: '09:35', end: '10:50' },
    ]);

    await mocks.waitForStat('ext-fit-import', event => event.data.blocks === 2);
  });

  test('"Open Fit My Schedule" opens the website without importing', async ({ context, openPage }) => {
    const page = await openPage(URLS.currentSchedule);
    await toggleButton(page).click();
    const opened = context.waitForEvent('page');
    await page.locator('#fit-open-btn').click();
    await expect(await opened).toHaveURL(/aggiesbp\.com\/discover\/fit\?utm_source=extension&utm_medium=fit-open$/);
  });
});

test.describe('College Scheduler: any other page', () => {
  test('shows the seat alerts panel with a sign-in prompt when signed out', async ({ openPage, mocks }) => {
    const page = await openPage(URLS.options);

    await expect(toggleButton(page)).toBeVisible();
    await toggleButton(page).click();
    await expect(panel(page)).not.toHaveClass(/collapsed/);
    await expect(panel(page).locator('.prof-panel-title')).toHaveText('Seat Alerts');

    // The background script asked the (mocked) API and it said 401.
    const account = panel(page).locator('.prof-account-status');
    await expect(account).toContainText('Not signed in');
    const signIn = account.getByRole('link', { name: /Sign in/ });
    await expect(signIn).toBeVisible();
    await expect(signIn).toHaveAttribute('href', /aggiesbp\.com\/auth\?redirectToPath=%2Fprofile%2Falerts/);

    await expect(page.locator('#prof-sidebar-tab-alerts .aggiesbp-alerts-title')).toHaveText('Seat Alerts');
    await expect(page.getByText('You are not watching any sections yet.')).toBeVisible();
    // The cart table on the page is scanned for sections to watch.
    await expect(page.locator('.aggiesbp-discovered-row')).toHaveCount(2);
    // And the full one gets an Add alert button in the cart table itself.
    await expect(page.locator('tr', { hasText: '41201' }).locator('.aggiesbp-inline-alert')).toHaveCount(1);

    // No professor lookups on this kind of page.
    expect(mocks.requests.filter(request => request.includes('/professors/details'))).toEqual([]);
    expect(mocks.unmocked).toEqual([]);
  });

  test('a generated schedule lists its Not Enrolled sections, even outside <main> (G-016)', async ({ openPage }) => {
    const page = await openPage(URLS.generatedSchedule);
    await toggleButton(page).click();
    await expect(panel(page).locator('.prof-panel-title')).toHaveText('Seat Alerts');
    const rows = page.locator('#prof-sidebar-tab-alerts .aggiesbp-discovered-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('CSCE 482-934 (CRN 37078) · Full');
    await expect(rows.nth(1)).toContainText('CSCE 489-500 (CRN 61343)');
    // CSCE 412 is Enrolled, so it is not offered.
    await expect(page.locator('#prof-sidebar-tab-alerts')).not.toContainText('58352');
  });

  test('a full section in the page table gets an Add alert button that works without a refresh', async ({ context, openPage, mocks }) => {
    await context.addCookies([{ name: 'st-access-token', value: E2E_ACCESS_TOKEN, url: OLD_SITE }]);
    const page = await openPage(URLS.generatedSchedule);
    // The panel opens over the right side of the page. At 1280px it covered the mock table's
    // Seats Open column on CI (Linux fonts are wider), so the click never landed.
    await page.setViewportSize({ width: 1920, height: 900 });
    const dialogs: string[] = [];
    page.on('dialog', dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });

    // Only the full section the student is not enrolled in: CSCE 412 is enrolled, CSCE 489 has seats.
    const inline = page.locator('.aggiesbp-inline-alert');
    await expect(inline).toHaveCount(1);
    await expect(page.locator('tr', { hasText: '37078' }).locator('.aggiesbp-inline-alert')).toHaveText('Add alert');

    await toggleButton(page).click();
    const watchedList = page.locator('#prof-sidebar-tab-alerts .aggiesbp-alerts-watched');
    await expect(watchedList).toContainText('You are not watching any sections yet.');
    // The panel's own scan still reads the seat count next to the button.
    await expect(page.locator('#prof-sidebar-tab-alerts .aggiesbp-discovered-row').first()).toContainText('CSCE 482-934 (CRN 37078) · Full');

    await inline.click();
    await expect(inline).toHaveText('Watching');
    await expect(inline).toBeDisabled();
    expect(mocks.tracked.map(t => t.section_id)).toEqual([`${TERM_CODE}-37078-CSCE-482-934`]);
    // The panel's list updates in place: no "refresh the tab".
    await expect(watchedList).toContainText(`CSCE 482-934 (CRN 37078, ${TERM_CODE})`);

    // Removing it in the panel turns the table button back on.
    await watchedList.getByRole('button', { name: 'Remove' }).click();
    await expect(inline).toHaveText('Add alert');
    await expect(inline).toBeEnabled();
    expect(dialogs).toEqual([]);
  });

  test('signed out, the table button explains why it could not add the alert', async ({ openPage }) => {
    const page = await openPage(URLS.generatedSchedule);
    const dialog = page.waitForEvent('dialog');
    const inline = page.locator('.aggiesbp-inline-alert');
    await inline.click();
    const shown = await dialog;
    expect(shown.message()).toContain('signed in to AggieSB+');
    await shown.dismiss();
    await expect(inline).toHaveText('Add alert');
  });

  test('Sign in opens the connect page, which asks for access to aggiesbp.com first (D-020)', async ({ context, extensionId, openPage }) => {
    const page = await openPage(URLS.options);
    await toggleButton(page).click();
    const account = panel(page).locator('.prof-account-status');
    await expect(account).toContainText('Not signed in');

    const opened = context.waitForEvent('page');
    await account.getByRole('link', { name: /Sign in/ }).click();
    const connect = await opened;
    await expect(connect).toHaveURL(`chrome-extension://${extensionId}/connect.html?from=account-status`);
    // The optional permission is not granted yet, so it explains the move instead of redirecting.
    await expect(connect.getByText('AggieSB+ moved to aggiesbp.com.')).toBeVisible();
    await expect(connect.getByRole('button', { name: 'Allow and sign in' })).toBeVisible();
    await expect(connect.getByRole('link', { name: 'Sign in without connecting' }))
      .toHaveAttribute('href', /^https:\/\/aggiesbp\.com\/auth\?redirectToPath=%2Fprofile%2Falerts&utm_source=extension&utm_medium=account-status$/);
  });
});
