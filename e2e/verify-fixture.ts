import { readFileSync } from 'node:fs';
import { expect, test as base, type Page, type TestInfo } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { watchBrowserErrors } from './browser-error-gate';

// Fixture of the `/verify-feature` scenarios (PAF-408), run by
// playwright.verify.config.ts. Mobile only: no desktop viewport.
const PHONE = { width: 390, height: 844 };
// Layout check on the local build only; the videos and the Pencil comparison stay at 390.
const OTHER_PHONES = [
  { width: 360, height: 800 },
  { width: 414, height: 896 }
];
const THEMES = ['light', 'dark'] as const;

type Locale = 'en' | 'es' | 'pt-BR';
type Fixtures = {
  /** A signed-in page in its own recorded context: one per account. */
  actor: (email: string, options?: { locale?: Locale }) => Promise<Page>;
  /** Whole-page light and dark screenshots, and a horizontal overflow check. */
  shot: (page: Page, name: string) => Promise<void>;
  /** For a scenario that expects a failure, for example a refused request. */
  allowBrowserError: (pattern: RegExp) => void;
  allowedErrors: RegExp[];
};

function loginCopy(locale: Locale) {
  const file = new URL(`../src/locales/${locale}/translation.json`, import.meta.url);
  const copy: {
    auth: { loginEmailLabel: string; loginPasswordLabel: string; loginSubmit: string };
  } = JSON.parse(readFileSync(file, 'utf8'));
  return copy.auth;
}

async function signIn(page: Page, baseURL: string, email: string, locale: Locale) {
  const copy = loginCopy(locale);
  try {
    await page.context().addCookies([{ name: 'locale', value: locale, url: baseURL }]);
    await page.goto('/login');
    await waitForHydratedPage(page);
    await page.getByLabel(copy.loginEmailLabel).fill(email);
    await page
      .getByLabel(copy.loginPasswordLabel, { exact: true })
      .fill(process.env.VERIFY_PASSWORD!);
    await page.getByRole('button', { name: copy.loginSubmit }).click();
    // An account without a player profile lands on onboarding.
    // A cold preview can take well over the default: the token request alone has taken 13s.
    await expect(page).toHaveURL(/\/(?:dashboard|onboarding)$/, { timeout: 60_000 });
    await waitForHydratedPage(page);
  } catch {
    // Playwright's error quotes the typed value, and a page snapshot would show the form.
    await page.goto('about:blank').catch(() => {});
    throw new Error('Sign-in failed for ' + email);
  }
}

async function attach(
  testInfo: Pick<TestInfo, 'attachments'>,
  name: string,
  path: string,
  contentType: string
) {
  testInfo.attachments.push({ name, path, contentType });
}

type RecordedActor = {
  email: string;
  drain: () => string[];
  page: {
    context(): { close(): Promise<void> };
    video(): { saveAs(path: string): Promise<void>; delete(): Promise<void> } | null;
  };
};

/** Closes every actor and saves its video; returns what the scenario must not pass with. */
export async function closeActors(
  actors: RecordedActor[],
  allowedErrors: RegExp[],
  testInfo: Pick<TestInfo, 'outputPath' | 'attachments'>
) {
  const unexpected: string[] = [];
  const failures: string[] = [];
  for (const { email, page, drain } of actors) {
    const who = email.split('@')[0]!;
    unexpected.push(
      ...drain()
        .filter((entry) => !allowedErrors.some((pattern) => entry.search(pattern) >= 0))
        .map((entry) => who + ': ' + entry)
    );
    // One actor's failure must not leave the others open or hide their errors.
    const attempt = async (what: string, step: () => Promise<void>) => {
      try {
        await step();
      } catch (error) {
        failures.push(`${who}: ${what}: ${String(error).split('\n')[0]}`);
      }
    };
    await attempt('context not closed', () => page.context().close());
    await attempt('video not saved', async () => {
      const video = testInfo.outputPath(`video-${who}.webm`);
      await page.video()!.saveAs(video);
      // Drops the copy under Playwright's random name.
      await page.video()!.delete();
      await attach(testInfo, 'video-' + who, video, 'video/webm');
    });
  }
  return { unexpected, failures };
}

export const test = base.extend<Fixtures>({
  // Playwright requires a destructuring pattern here, even an empty one.
  // oxlint-disable-next-line no-empty-pattern
  allowedErrors: async ({}, use) => use([]),

  allowBrowserError: async ({ allowedErrors }, use) =>
    use((pattern) => void allowedErrors.push(pattern)),

  actor: async ({ browser, baseURL, allowedErrors }, use, testInfo) => {
    const actors: Array<{ email: string; page: Page; drain: () => string[] }> = [];
    await use(async (email, { locale = 'en' } = {}) => {
      // The context takes the config's `use` options, except video.
      const context = await browser.newContext({
        recordVideo: { dir: testInfo.outputDir, size: PHONE }
      });
      const page = await context.newPage();
      actors.push({ email, page, drain: watchBrowserErrors(page) });
      await signIn(page, baseURL!, email, locale);
      return page;
    });
    const { unexpected, failures } = await closeActors(actors, allowedErrors, testInfo);
    // Soft, so a teardown failure is reported alongside the browser errors, not instead of them.
    expect.soft(unexpected, 'Unexpected browser errors').toEqual([]);
    expect(failures, 'Teardown failures').toEqual([]);
  },

  // oxlint-disable-next-line no-empty-pattern
  shot: async ({}, use, testInfo) => {
    const names = new Set<string>();
    await use(async (page, name) => {
      // A repeated name would silently overwrite the earlier screen.
      if (!/^[\w-]+$/.test(name) || names.has(name))
        throw new Error('shot name must be unique, with letters, digits and dashes: ' + name);
      names.add(name);
      const previous = page.viewportSize()!;
      const theme = await page.evaluate(() => document.documentElement.dataset.theme);
      const viewports = process.env.VERIFY_TARGET === 'local' ? [PHONE, ...OTHER_PHONES] : [PHONE];
      const scroll = await page.evaluate(() => window.scrollY);
      // A dialog belongs to the screen, not to the page behind it: keep the phone height.
      const dialogs = await page
        .locator('[role="dialog"], [role="alertdialog"]')
        .filter({ visible: true })
        .count();
      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        // The whole page as one tall viewport: a headed `fullPage` capture leaves the fixed tab
        // bar in the middle of the image, over the content.
        if (dialogs === 0) {
          const height = await page.evaluate(() => document.documentElement.scrollHeight);
          await page.setViewportSize({
            width: viewport.width,
            height: Math.max(height, viewport.height)
          });
        }
        for (const next of THEMES) {
          await page.evaluate((value) => (document.documentElement.dataset.theme = value), next);
          const file = `${name}-${viewport.width}-${next}.png`;
          const path = testInfo.outputPath(file);
          await page.screenshot({ path, animations: 'disabled' });
          await attach(testInfo, file, path, 'image/png');
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect
          .soft(overflow, `${name}: horizontal overflow at ${viewport.width}px`)
          .toBeLessThanOrEqual(0);
      }
      await page.setViewportSize(previous);
      await page.evaluate((top) => window.scrollTo(0, top), scroll);
      // Switched in place so open dialogs and form state survive.
      await page.evaluate((value) => {
        if (value === undefined) delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = value;
      }, theme);
    });
  }
});

export { expect };
