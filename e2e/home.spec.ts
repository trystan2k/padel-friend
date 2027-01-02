import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { waitForHydratedPage } from './auth-helpers';
import { watchBrowserErrors } from './browser-error-gate';
import { copies, fill, fixtures, sql, type Actor } from './matches-management-fixtures';
import { assertChipsStepAside } from './route-chrome';

const BASE_URL = 'http://127.0.0.1:4173';

// Root (`/`) is the Google-facing public landing page, not a redirect. `/login` stays the
// unchanged auth surface, so every auth-screen assertion below loads it directly.
const PRIVACY_CONTACT_EMAIL = 'trystan2k@gmail.com';

const homepageLocales = ['en', 'es', 'pt-BR'] as const;

function homepageCopy(locale: string): {
  auth: { welcomeTitle: string; or: string; accountPrompt: string; privacyLink: string };
  privacy: { title: string; backHome: string };
  publicHomepage: {
    hero: { title: string };
    actions: { signIn: string; createAccount: string };
  };
} {
  return JSON.parse(
    readFileSync(new URL(`../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
  );
}

async function expectPublicLinks(page: Page, locale: string): Promise<void> {
  const copy = homepageCopy(locale);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.publicHomepage.hero.title);
  await expect(
    page.getByRole('link', { name: copy.publicHomepage.actions.signIn })
  ).toHaveAttribute('href', '/login');
  await expect(
    page.getByRole('link', { name: copy.publicHomepage.actions.createAccount })
  ).toHaveAttribute('href', '/onboarding/account');
  await expect(page.getByRole('link', { name: copy.auth.privacyLink })).toHaveAttribute(
    'href',
    '/privacy'
  );
  await expect(page.getByRole('link', { name: PRIVACY_CONTACT_EMAIL })).toHaveAttribute(
    'href',
    `mailto:${PRIVACY_CONTACT_EMAIL}`
  );
}

const switcherName = /, switch community$/;

test.describe('public homepage at root', () => {
  test('serves localized SSR HTML without redirect for every locale cookie', async ({
    request,
    page
  }) => {
    for (const locale of homepageLocales) {
      const copy = homepageCopy(locale);
      const response = await request.get('/', {
        maxRedirects: 0,
        headers: { cookie: `locale=${locale}` }
      });
      expect(response.status(), locale).toBe(200);
      expect(response.headers()['location']).toBeUndefined();
      expect(response.headers()['content-type']).toContain('text/html');
      const cacheControl = response.headers()['cache-control'] ?? '';
      expect(cacheControl).toContain('private');
      expect(cacheControl).toContain('no-store');
      const vary = (response.headers()['vary'] ?? '').toLowerCase();
      expect(vary).toContain('cookie');
      expect(vary).toContain('accept-language');
      const html = await response.text();
      expect(html).toContain(`lang="${locale}"`);
      expect(html).toContain(copy.publicHomepage.hero.title);
      for (const href of [
        '/login',
        '/onboarding/account',
        '/privacy',
        `mailto:${PRIVACY_CONTACT_EMAIL}`
      ])
        expect(html).toContain(`href="${href}"`);

      await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }]);
      const watched = watchBrowserErrors(page);
      await page.goto('/');
      expect(new URL(page.url()).pathname).toBe('/');
      await waitForHydratedPage(page);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expectPublicLinks(page, locale);
      expect(watched()).toEqual([]);
    }
  });

  test('a guest reaches every real destination from the homepage', async ({ page }) => {
    const copy = homepageCopy('en');
    const targets = [
      {
        link: copy.publicHomepage.actions.signIn,
        path: '/login',
        landmark: () => page.getByRole('heading', { name: copy.auth.welcomeTitle })
      },
      {
        link: copy.publicHomepage.actions.createAccount,
        path: '/onboarding/account',
        landmark: () => page.locator('#signup-email')
      },
      {
        link: copy.auth.privacyLink,
        path: '/privacy',
        landmark: () => page.getByRole('heading', { level: 1, name: copy.privacy.title })
      }
    ];
    for (const { link, path, landmark } of targets) {
      await page.context().addCookies([{ name: 'locale', value: 'en', url: BASE_URL }]);
      await page.goto('/');
      await waitForHydratedPage(page);
      await page.getByRole('link', { name: link }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(landmark()).toBeVisible();
    }
  });
});

test.describe('Google sign-in OAuth failure handling', () => {
  test.use({ serviceWorkers: 'block' });

  test('OAuth start targets Google PKCE authorization and stays disabled while navigation is held', async ({
    page
  }) => {
    let authorizeAttempts = 0;
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/auth/v1/authorize**', async (route) => {
      authorizeAttempts += 1;
      await held;
      await route.abort();
    });
    const samples: boolean[] = [];
    let sampling = false;
    page.on('console', (message) => {
      if (sampling && message.text().startsWith('pf-google-disabled:'))
        samples.push(message.text() === 'pf-google-disabled:true');
    });
    await page.addInitScript(() => {
      window.setInterval(() => {
        const google = [...document.querySelectorAll('main button')].find(
          (button): button is HTMLButtonElement =>
            button instanceof HTMLButtonElement &&
            button.querySelector('span[aria-hidden="true"]')?.textContent === 'G'
        );
        if (google) console.log(`pf-google-disabled:${String(google.disabled)}`);
      }, 50);
    });
    await page.goto('/login');
    await waitForHydratedPage(page);
    const request = page.waitForRequest('**/auth/v1/authorize**');
    const click = page.getByRole('button', { name: 'Continue with Google' }).click();
    const authorize = new URL((await request).url());
    expect(authorize.pathname).toBe('/auth/v1/authorize');
    expect(authorize.searchParams.get('provider')).toBe('google');
    expect(authorize.searchParams.get('code_challenge_method')).toBe('s256');
    expect(authorize.searchParams.get('code_challenge')).toBeTruthy();
    const callback = new URL(authorize.searchParams.get('redirect_to')!);
    expect(callback.origin).toBe(BASE_URL);
    expect(callback.pathname).toBe('/auth/callback');
    sampling = true;
    await expect.poll(() => samples.length).toBeGreaterThanOrEqual(10);
    expect(samples.every(Boolean)).toBe(true);
    expect(authorizeAttempts).toBe(1);
    release();
    await click;
  });
});

// Selected-community Home: URL-backed context, deterministic default membership, generic
// fallback for a stale selection and no private names for non-members.
test.describe('community Home', () => {
  const home = copies.en.home;
  test.use({ serviceWorkers: 'block' });
  test.describe.configure({ mode: 'serial' });

  let f: Awaited<ReturnType<typeof fixtures>>;
  let member: Actor;
  let second: string;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    f = await fixtures(browser, { memberCount: 2, communityName: 'Home Alpha Club' });
    member = f.members[0]!;
    const created = await f.creator.client.rpc('create_community', {
      p_name: 'Home Beta Club',
      p_visibility: 'public',
      p_join_policy: 'instant'
    });
    if (created.error || typeof created.data !== 'string')
      throw created.error ?? new Error('No second community');
    second = created.data;
    const joined = await member.client.rpc('join_public_community', { p_community_id: second });
    if (joined.error) throw joined.error;
    await f.event(2);
  });
  test.afterAll(async () => {
    test.setTimeout(120_000);
    if (second)
      await sql(`do $$ begin
        lock table public.communities in share row exclusive mode;
        alter table public.community_members disable trigger community_member_guard;
        delete from public.notifications where community_id='${second}';
        delete from public.community_members where community_id='${second}';
        delete from public.community_audit_log where community_id='${second}';
        delete from public.communities where id='${second}';
        alter table public.community_members enable trigger community_member_guard;
      end $$`);
    await f?.cleanup();
  });
  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('defaults to the first membership, shows its next match and switches by keyboard', async () => {
    const page = await f.page(member);
    const switcher = page.getByRole('button', { name: switcherName });
    const sheet = page.getByRole('dialog', { name: copies.en.communitySwitcher.title });
    await expect(switcher).toContainText('Home Alpha Club');
    const next = page.getByRole('region', { name: home.nextMatch.title });
    const card = next.getByRole('article', { name: 'Management court' });
    await expect(card.getByRole('link', { name: home.nextMatch.open })).toHaveAttribute(
      'href',
      /^\/matches\/[0-9a-f-]{36}$/
    );
    // Open matches are not repeated on Home: the Matches list stays one tap away.
    await expect(next.getByRole('link', { name: home.available.all })).toHaveAttribute(
      'href',
      '/matches'
    );

    await switcher.focus();
    await page.keyboard.press('Enter');
    await sheet.getByRole('button', { name: 'Home Beta Club' }).press('Enter');
    await expect(page).toHaveURL(new RegExp(`/dashboard\\?community=${second}$`));
    await expect(sheet).toBeHidden();
    await expect(switcher).toBeFocused();
    await expect(switcher).toContainText('Home Beta Club');
    await expect(next.getByRole('article', { name: home.noMatch.emptyTitle })).toContainText(
      fill(home.noMatch.members_other, { formatted: 2 })
    );
    await expect(next.getByRole('link', { name: home.noMatch.create })).toHaveAttribute(
      'href',
      `/matches/create?communityId=${second}`
    );

    // Deep link and reload keep the selected community.
    await page.reload();
    await waitForHydratedPage(page);
    await expect(switcher).toContainText('Home Beta Club');
    await page.goBack();
    await expect(switcher).toContainText('Home Alpha Club');
    // Language and theme stay in Me; Home draws no floating controls.
    await assertChipsStepAside(page, 'Home');

    await page
      .getByRole('navigation', { name: copies.en.appShell.navigation })
      .getByRole('link', { name: copies.en.appShell.nav.community })
      .click();
    const overview = page.locator('[data-community-view="overview"]');
    const communitySwitcher = overview.getByRole('button', { name: switcherName });
    await expect(communitySwitcher).toContainText('Home Alpha Club');
    await communitySwitcher.focus();
    await page.keyboard.press('Enter');
    await sheet.getByRole('button', { name: 'Home Beta Club' }).click();
    // The index address carries the choice.
    await expect(page).toHaveURL(new RegExp(`/community\\?community=${second}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Home Beta Club');
    await expect(page.getByRole('link', { name: home.ranking.title, exact: true })).toHaveAttribute(
      'href',
      `/community/${second}/ranking`
    );
  });
});

// Visual smoke: Home, en light 390x844. The date, greeting and time left follow the server clock,
// so they are normalised before the screenshot; fixture match times are fixed. Tagged @visual:
// excluded from the fast lane (VISUAL_GREP), part of the full pnpm test:e2e gate.
const HOME_VISUAL_BUDGET = 0.01;

test.describe('Home visual smoke', { tag: '@visual' }, () => {
  test.use({ serviceWorkers: 'block' });

  let f: Awaited<ReturnType<typeof fixtures>>;
  let player: Actor;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    f = await fixtures(browser, { memberCount: 5, communityName: 'Home Visual Club' });
    player = f.members[4]!;
    // Five registrations on an uncapped event: four play, the fifth is Reserve and raises an attention card.
    await f.event(6);
  });
  test.afterAll(async () => {
    test.setTimeout(120_000);
    await f?.cleanup();
  });

  test('Home matches the Pencil composition: en light 390', async () => {
    test.setTimeout(120_000);
    const page = await f.page(player, 'en', 390, 'light', 844);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('#home-actions li').first()).toBeVisible();
    const card = page.locator('#home-next-match article');
    await expect(card).toBeVisible();
    // The next match and its main action need no scrolling.
    await expect(card.getByRole('link', { name: copies.en.home.nextMatch.open })).toBeInViewport({
      ratio: 1
    });
    await expect(page.getByRole('heading', { level: 1 })).toContainText(player.name);
    await page.evaluate((name) => {
      document.querySelector('#home-top time')!.textContent = 'Fixed day';
      document.querySelector('#home-greeting')!.textContent = `Hello, ${name}`;
      document.querySelector('#home-next-match article p')!.textContent = 'Fixed time left';
    }, player.name);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page).toHaveScreenshot('home-mobile-light.png', {
      maxDiffPixelRatio: HOME_VISUAL_BUDGET
    });
  });
});
