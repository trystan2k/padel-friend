import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { waitForHydratedPage } from './auth-helpers';

// Visual smoke: login Welcome (Pencil wzWLt) at 390x800, English, light. The baseline is the Pencil
// export minus its 44px OS status bar with the brand tile masked magenta; it is not Chromium-captured,
// so never run this spec with --update-snapshots.
const en: { auth: { welcomeTitle: string } } = JSON.parse(
  readFileSync(new URL('../src/locales/en/translation.json', import.meta.url), 'utf8')
);
const baseURL = 'http://127.0.0.1:4173';

test.use({
  viewport: { width: 390, height: 800 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
  locale: 'en-US',
  serviceWorkers: 'block'
});

test('Welcome matches frame wzWLt', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await context.addCookies([
    { name: 'locale', value: 'en', url: baseURL },
    { name: 'theme', value: 'light', url: baseURL }
  ]);
  await page.clock.setFixedTime(new Date('2026-09-30T12:00:00Z'));
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: en.auth.welcomeTitle })).toBeVisible();
  await waitForHydratedPage(page);
  await page.evaluate(async () => {
    await Promise.all(
      ['400', '500', '600', '700', '800'].map((weight) =>
        document.fonts.load(`${weight} 16px Figtree`)
      )
    );
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images, async (image) => {
        if (!image.complete) await image.decode();
      })
    );
  });
  await expect(page).toHaveScreenshot('login-welcome.png', {
    animations: 'disabled',
    caret: 'hide',
    threshold: 0.1,
    maxDiffPixelRatio: 0.0165,
    mask: [page.locator('main img')],
    maskColor: '#FF00FF'
  });
});
