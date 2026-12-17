import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { waitForHydratedPage } from './auth-helpers';

// Visual smoke: login Welcome at 390x800, English, light. Chromium baseline; the brand image is masked.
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

test('login welcome screen looks as expected', async ({ page, context }) => {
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
    // Same-renderer baseline with fonts, clock and motion pinned: only anti-aliasing noise remains.
    maxDiffPixelRatio: 0.002,
    mask: [page.locator('main img')]
  });
});
