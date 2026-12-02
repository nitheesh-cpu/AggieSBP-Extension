import { expect, test } from './fixtures';

test.describe('Onboarding', () => {
  test('opens by itself when the extension is installed', async ({ context, extensionId, mocks }) => {
    void mocks;
    // The background script opens onboarding.html from runtime.onInstalled (reason "install"), which
    // Chromium fires when it loads an unpacked extension into a new profile. The tab may already be
    // open by the time the test starts, so look at the existing pages as well as new ones.
    const onboardingUrl = `chrome-extension://${extensionId}/onboarding.html`;
    await expect.poll(() => context.pages().map(page => page.url())).toContain(onboardingUrl);

    const page = context.pages().find(candidate => candidate.url() === onboardingUrl)!;
    await expect(page.locator('#tour-modal')).toBeVisible();
    await expect(page.locator('#tour-modal-title')).not.toBeEmpty();
  });

  test('the tour waits for each action and shows the table bell', async ({ context, extensionId, mocks }) => {
    void mocks;
    const page = await context.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html`);
    await page.getByRole('button', { name: 'Start the tour' }).click();
    const title = page.locator('#tour-tip-title');
    const next = page.locator('#tour-next');

    // Steps that wait for a click hide Next; the click itself moves the tour on (after "Nice!").
    const actions: Record<string, () => Promise<void>> = {
      'Meet the AggieSB+ button': () => page.locator('#prof-toggle-btn').click(),
      'Section full? Get an alert': () => page.locator('.prof-sidebar-tab[data-tab="alerts"]').click(),
      'Watch a full section': () => page.locator('#demo-discovered .aggiesbp-alerts-add-btn').first().click(),
    };
    for (let i = 0; i < 12; i++) {
      const current = (await title.textContent()) ?? '';
      if (current === 'Or straight from the table') break;
      const action = actions[current];
      if (action) {
        await expect(next).toBeHidden();
        await action();
      } else {
        await next.click();
      }
      await expect(title).not.toHaveText(current);
    }

    // The cart's full section has a bell; Next waits for it.
    await expect(title).toHaveText('Or straight from the table');
    await expect(next).toBeHidden();
    const bell = page.locator('#mock-cart-body .aggiesbp-inline-alert');
    await expect(bell).toHaveAttribute('data-state', 'add');
    await bell.click();
    await expect(bell).toHaveAttribute('data-state', 'watching');

    await expect(title).toHaveText('It follows you around');
    await expect(next).toBeHidden();
    await page.locator('#prof-toggle-btn').click();
    await expect(title).toHaveText('Alerts from anywhere');
    // Both the section added in the panel and the one added from the table.
    await expect(page.locator('#demo-watched')).toContainText('CSCE 221-501');
    await expect(page.locator('#demo-watched')).toContainText('CSCE 221-503');
  });

  test('the tour can be opened again from the popup Help tab', async ({ context, extensionId, mocks }) => {
    void mocks;
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/index.html`);
    await popup.getByRole('button', { name: 'Help', exact: true }).click();
    const opened = context.waitForEvent('page', page => page.url().endsWith('/onboarding.html'));
    await popup.locator('#open-tour').click();
    const tour = await opened;
    await expect(tour.locator('#tour-modal')).toBeVisible();
  });
});
