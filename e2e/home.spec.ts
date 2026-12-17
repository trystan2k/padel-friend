import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { waitForHydratedPage } from './auth-helpers';
import { watchBrowserErrors } from './browser-error-gate';
import { copies, fixtures, sql, type Actor } from './matches-management-fixtures';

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

  test('negotiates Accept-Language without a cookie and lets the cookie win', async ({
    request
  }) => {
    for (const [header, locale] of [
      ['es-ES,es;q=0.9', 'es'],
      ['pt-BR,pt;q=0.9', 'pt-BR'],
      ['fr-FR,fr;q=0.9', 'en']
    ] as const) {
      const response = await request.get('/', {
        maxRedirects: 0,
        headers: { 'accept-language': header }
      });
      expect(response.status(), header).toBe(200);
      const html = await response.text();
      expect(html, header).toContain(`lang="${locale}"`);
      expect(html, header).toContain(homepageCopy(locale).publicHomepage.hero.title);
    }

    const cookieWins = await request.get('/', {
      maxRedirects: 0,
      headers: { 'accept-language': 'es-ES,es;q=0.9', cookie: 'locale=pt-BR' }
    });
    expect(await cookieWins.text()).toContain('lang="pt-BR"');
  });

  test('the native locale selector changes copy and agrees after reload', async ({ page }) => {
    await page.context().addCookies([{ name: 'locale', value: 'en', url: BASE_URL }]);
    await page.goto('/');
    await waitForHydratedPage(page);
    await expectPublicLinks(page, 'en');

    for (const locale of ['es', 'pt-BR'] as const) {
      await page.locator('#locale').selectOption(locale);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expectPublicLinks(page, locale);
      await page.reload();
      await waitForHydratedPage(page);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('#locale')).toHaveValue(locale);
      await expectPublicLinks(page, locale);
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

test('privacy keeps the existing policy layout and public preferences at 320px', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.context().addCookies([
    { name: 'locale', value: 'en', url: BASE_URL },
    { name: 'theme', value: 'light', url: BASE_URL }
  ]);
  await page.goto('/privacy');
  await waitForHydratedPage(page);
  await expect(page.locator('[data-public-homepage]')).toHaveCount(0);
  await expect(page.getByRole('main').locator('section[aria-labelledby]').first()).toBeVisible();
  // Privacy frame (QqUGZ): the header "Back to home" link replaces the old sign-in footer link.
  await expect(
    page.getByRole('link', { name: homepageCopy('en').privacy.backHome })
  ).toHaveAttribute('href', '/');
  await page.locator('#locale').selectOption('es');
  await page.locator('#theme').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    homepageCopy('es').privacy.title
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('login keeps its localized Welcome screen when loaded directly', async ({ page }) => {
  for (const locale of homepageLocales) {
    const copy = homepageCopy(locale);
    await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }]);
    const login = await page.goto('/login');
    expect(new URL(page.url()).pathname).toBe('/login');
    expect(await login?.text()).toContain(copy.auth.welcomeTitle);
    await expect(page.getByRole('heading', { name: copy.auth.welcomeTitle })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByText(copy.auth.or, { exact: true })).toBeVisible();
    await expect(page.getByText(copy.auth.accountPrompt)).toBeVisible();
  }
});

test('login controls retain design typography across themes', async ({ page }) => {
  for (const theme of ['light', 'dark'] as const) {
    await page.context().addCookies([{ name: 'theme', value: theme, url: BASE_URL }]);
    await page.goto('/login');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const submit = page.locator('form button[type="submit"]');
    await expect(submit).toBeVisible();
    // Clubhouse frame B3Uqv: 16px bold button labels (control.styles.ts).
    expect(await submit.evaluate((element) => getComputedStyle(element).fontSize)).toBe('16px');
  }
});

test('OAuth callback rejects missing or denied codes without redirecting off-site', async ({
  request,
  page
}) => {
  for (const path of ['/auth/callback', '/auth/callback?error=access_denied']) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers()['location']).toBe(`${BASE_URL}/login?authError=1`);
    expect(response.headers()['cache-control']).toBe('private, no-store');
  }

  await page.goto('/login?authError=1');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.getByText('Google sign-in was not completed. Please try again.')).toBeVisible();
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

  test('failed OAuth initialization displays translated error and allows retry', async ({
    page
  }) => {
    await page.addInitScript(() => {
      const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
      if (!descriptor?.get || !descriptor.set) return;
      const get = descriptor.get.bind(document);
      const set = descriptor.set.bind(document);
      Object.defineProperty(document, 'cookie', {
        get: () => get(),
        set(value: string) {
          if (value.includes('-code-verifier=')) throw new TypeError('cookie storage unavailable');
          set(value);
        }
      });
    });
    await page.goto('/login');
    await waitForHydratedPage(page);
    const google = page.getByRole('button', { name: 'Continue with Google' });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await google.click();
      await expect(
        page.getByText('Google sign-in was not completed. Please try again.')
      ).toBeVisible();
      await expect(google).toBeEnabled();
      expect(new URL(page.url()).pathname).toBe('/login');
    }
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
    const switcher = page.getByRole('combobox', { name: new RegExp(home.switcherLabel) });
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
    await expect(page.getByText(home.available.title, { exact: true })).toHaveCount(0);

    await switcher.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('option', { name: 'Home Beta Club' }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard\\?community=${second}$`));
    await expect(switcher).toContainText('Home Beta Club');
    await expect(next.getByText(home.nextMatch.empty)).toBeVisible();
    await expect(next.getByRole('article')).toHaveCount(0);

    // Deep link and reload keep the selected community.
    await page.reload();
    await waitForHydratedPage(page);
    await expect(
      page.getByRole('combobox', { name: new RegExp(home.switcherLabel) })
    ).toContainText('Home Beta Club');
    await page.goBack();
    await expect(
      page.getByRole('combobox', { name: new RegExp(home.switcherLabel) })
    ).toContainText('Home Alpha Club');

    await page
      .getByRole('navigation', { name: copies.en.appShell.navigation })
      .getByRole('link', { name: copies.en.appShell.nav.community })
      .click();
    const overview = page.locator('[data-community-view="overview"]');
    const communitySwitcher = overview.getByRole('combobox', {
      name: new RegExp(home.switcherLabel)
    });
    await expect(communitySwitcher).toContainText('Home Alpha Club');
    await communitySwitcher.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('option', { name: 'Home Beta Club' }).click();
    await expect(page).toHaveURL(new RegExp(`/community/${second}/?$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home Beta Club');
    await expect(page.getByRole('link', { name: home.ranking.title, exact: true })).toHaveAttribute(
      'href',
      `/community/${second}/ranking`
    );
  });

  test('a stale or foreign selection falls back without naming any community', async () => {
    const page = await f.page(member);
    await page.goto(`/dashboard?community=${crypto.randomUUID()}`);
    await waitForHydratedPage(page);
    await expect(page.getByText(home.selectionUnavailable)).toBeVisible();
    await expect(
      page.getByRole('combobox', { name: new RegExp(home.switcherLabel) })
    ).toContainText('Home Alpha Club');
  });

  test('a player without a community is offered discovery and sees no community data', async () => {
    const page = await f.page(f.guest);
    await page.goto(`/dashboard?community=${f.community}`);
    await waitForHydratedPage(page);
    await expect(page.getByRole('link', { name: home.noCommunity.action })).toBeVisible();
    await expect(page.getByText('Home Alpha Club')).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: new RegExp(home.switcherLabel) })).toHaveCount(
      0
    );
  });

  test('keeps profile, community and notification entries and gives every nav item a target', async () => {
    const page = await f.page(member);
    await expect(page.getByRole('link', { name: /Notifications/ })).toBeVisible();
    const nav = page.getByRole('navigation', { name: copies.en.appShell.navigation });
    const { nav: labels } = copies.en.appShell;
    for (const name of [labels.home, labels.matches, labels.create, labels.community, labels.me])
      await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    await expect(nav.getByRole('link')).toHaveCount(5);
    await expect(page.getByRole('region', { name: home.ranking.title })).toHaveCount(0);
    await expect(page.getByRole('region', { name: home.activity.title })).toHaveCount(0);
    await nav.getByRole('link', { name: labels.community }).click();
    await expect(page).toHaveURL(/\/community\/?$/);
    await expect(page.locator('[data-community-view="overview"]')).toBeVisible();
    await expect(page.getByRole('link', { name: home.ranking.title, exact: true })).toBeVisible();
    for (const link of await nav.getByRole('link').all()) {
      const box = await link.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test('keeps the bottom navigation visible at the top and after scrolling to the end', async () => {
    const page = await f.page(member);
    const nav = page.getByRole('navigation', { name: copies.en.appShell.navigation });
    const viewport = page.viewportSize();
    const withinViewport = async () => {
      const box = await nav.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height);
    };
    await page.evaluate(() => window.scrollTo(0, 0));
    await withinViewport();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await withinViewport();
    await expect(nav).toBeVisible();
  });

  test('gives every Home text link a 44px target in both dimensions', async () => {
    const page = await f.page(member);
    for (const link of await page.locator('#home-actions a, #home-next-match a').all()) {
      const box = await link.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});

// Visual smoke: Home, en light 390x844. The header date follows the wall clock, so it is normalised
// before the screenshot; fixture match times are fixed. Tagged @visual: excluded from the fast lane
// (VISUAL_GREP), part of the full pnpm test:e2e gate.
const HOME_VISUAL_BUDGET = 0.01;
const NORMALIZED_DATE = 'Fixed day · UTC';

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
    await expect(page.locator('#home-next-match article').first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(player.name);
    await expect(page.locator('#home-top > div:nth-child(2) time')).toContainText('UTC');
    await page.evaluate((text) => {
      for (const time of document.querySelectorAll('#home-top > div:nth-child(2) time'))
        time.textContent = text;
    }, NORMALIZED_DATE);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page).toHaveScreenshot('home-mobile-light.png', {
      maxDiffPixelRatio: HOME_VISUAL_BUDGET
    });
  });
});
