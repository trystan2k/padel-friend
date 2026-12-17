import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { testSupabaseConfig } from './test-supabase-config';
import { createClient } from '@supabase/supabase-js';
import { submitAndWaitForAuthDestination, waitForHydratedPage } from './auth-helpers';

type LocaleCopy = {
  auth: {
    signupLink: string;
    emailAddress: string;
    signupPasswordLabel: string;
    signupSubmit: string;
  };
  onboarding: {
    name: string;
    preciseLevel: string;
    side: string;
    sideLeftShort: string;
    save: string;
  };
  communityOnboarding: { [key: string]: string } & {
    lead: string;
    skip: string;
    createLead: string;
    createEntry: string;
    nameLabel: string;
    visibilityLegend: string;
    private: string;
    cityLabel: string;
    createSubmit: string;
    adminNote: string;
    back: string;
    created: string;
    finish: string;
    emptySearch: string;
    searchLoading: string;
    loadFailed: string;
    searchLabel: string;
    descriptionLabel: string;
    openJoin: string;
    join: string;
    requestToJoin: string;
    requestPending: string;
    joined: string;
    invalidName: string;
  };
};
const en: LocaleCopy = JSON.parse(
  readFileSync(new URL('../src/locales/en/translation.json', import.meta.url), 'utf8')
);

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  serviceWorkers: 'block',
  colorScheme: 'light'
});

function localClient() {
  const { url, key } = testSupabaseConfig();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function player(page: Page): Promise<string> {
  await page.goto('/login');
  await waitForHydratedPage(page);
  await page.getByRole('link', { name: en.auth.signupLink }).click();
  await waitForHydratedPage(page);
  const email = page.locator('#signup-email');
  await expect(email).toBeEnabled();
  const address = `community-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@test.local`;
  await email.fill(address);
  await page.getByLabel(en.auth.signupPasswordLabel).fill('Password123!');
  await submitAndWaitForAuthDestination(page, /\/onboarding$/, () =>
    page.getByRole('button', { name: en.auth.signupSubmit }).click()
  );
  await waitForHydratedPage(page);
  await page.getByLabel(en.onboarding.name).fill('Discovery Player');
  await page.getByLabel(en.onboarding.preciseLevel).fill('3.0');
  await page
    .getByRole('group', { name: en.onboarding.side })
    .getByRole('radio', { name: en.onboarding.sideLeftShort })
    .check();
  await page.getByRole('button', { name: en.onboarding.save }).click();
  await expect(page).toHaveURL(/\/onboarding\/community$/);
  await waitForHydratedPage(page);
  return address;
}

async function geometry(
  locator: Locator,
  expected: Partial<{ x: number; y: number; width: number; height: number }>
) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    const value = expected[key];
    if (value !== undefined)
      expect(
        Math.abs(box![key] - value),
        `${key}: Pencil ${value}, browser ${box![key]}`
      ).toBeLessThanOrEqual(1);
  }
}

async function assertRawLocale(
  page: Page,
  response: Awaited<ReturnType<Page['goto']>>,
  locale: string,
  title: string
) {
  expect(response, 'navigation must return an HTML response').not.toBeNull();
  expect(response!.ok()).toBeTruthy();
  expect(response!.headers()['content-type']).toContain('text/html');
  await assertRawMarkupLocale(page, await response!.text(), locale, title);
}

async function assertRawMarkupLocale(page: Page, markup: string, locale: string, title: string) {
  const actual = await page.evaluate((source) => {
    const detached = new DOMParser().parseFromString(source, 'text/html');
    return {
      lang: detached.documentElement.lang,
      heading: detached.querySelector('h1')?.textContent?.trim()
    };
  }, markup);
  expect(actual.lang).toBe(locale);
  expect(actual.heading).toBe(title);
}

async function tokenColor(page: Page, name: string) {
  return page.evaluate((token) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${token})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, name);
}

for (const theme of ['light', 'dark'] as const) {
  test(`JO4DC visibility radios keep a 22px ring and selected card border (${theme})`, async ({
    page
  }) => {
    await player(page);
    await page
      .context()
      .addCookies([{ name: 'theme', value: theme, url: 'http://127.0.0.1:4173' }]);
    await page.goto('/onboarding/community?view=create');
    await waitForHydratedPage(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const group = page.getByRole('radiogroup', { name: en.communityOnboarding.visibilityLegend });
    const radios = group.getByRole('radio');
    const read = (radio: Locator) =>
      radio.evaluate((node) => {
        const style = getComputedStyle(node);
        const label = node.closest('label')!;
        const labelStyle = getComputedStyle(label);
        const box = node.getBoundingClientRect();
        return {
          width: box.width,
          height: box.height,
          ringWidth: style.borderTopWidth,
          ringColor: style.borderTopColor,
          labelWidth: labelStyle.borderTopWidth,
          labelColor: labelStyle.borderTopColor
        };
      });
    const green = await tokenColor(page, '--color-green');
    const muted = await tokenColor(page, '--color-muted');
    const line = await tokenColor(page, '--color-line');

    const checked = await read(radios.nth(0));
    const unchecked = await read(radios.nth(1));
    expect(checked).toMatchObject({ width: 22, height: 22, ringColor: green, labelColor: green });
    expect(Number.parseFloat(checked.ringWidth)).toBeGreaterThan(2);
    expect(unchecked).toMatchObject({
      width: 22,
      height: 22,
      ringWidth: '2px',
      ringColor: muted,
      labelWidth: '1px',
      labelColor: line
    });

    await group.getByText(en.communityOnboarding.private, { exact: true }).click();
    await expect(radios.nth(1)).toBeChecked();
    const swappedChecked = await read(radios.nth(1));
    const swappedUnchecked = await read(radios.nth(0));
    expect(swappedChecked).toMatchObject({
      width: 22,
      height: 22,
      ringColor: green,
      labelColor: green
    });
    expect(Number.parseFloat(swappedChecked.ringWidth)).toBeGreaterThan(2);
    expect(swappedUnchecked).toMatchObject({
      ringWidth: '2px',
      ringColor: muted,
      labelColor: line
    });

    await radios.nth(1).focus();
    await page.keyboard.press('ArrowUp');
    await expect(radios.nth(0)).toBeChecked();
  });
}

test('wide dark creation keeps its controls centered and keyboard accessible', async ({ page }) => {
  await player(page);
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.context().addCookies([{ name: 'theme', value: 'dark', url: 'http://127.0.0.1:4173' }]);
  await page.goto('/onboarding/community?view=create');
  await waitForHydratedPage(page);
  const name = page.getByRole('textbox', { name: en.communityOnboarding.nameLabel });
  await name.focus();
  await page.keyboard.press('Tab');
  const city = page.getByRole('textbox', { name: en.communityOnboarding.cityLabel });
  await expect(city).toBeFocused();
  await geometry(city, { x: 420, width: 440, height: 52 });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('live search keeps keyboard focus across debounce and server results', async ({ page }) => {
  await player(page);
  const input = page.getByRole('searchbox', { name: en.communityOnboarding.searchLabel });
  await input.focus();
  await input.pressSequentially('NeverMatch');
  await expect(page).toHaveURL(/q=NeverMatch/);
  await expect(page.getByText(en.communityOnboarding.emptySearch)).toBeVisible();
  await expect(input).toBeFocused();
  await input.pressSequentially('Again');
  await expect(page).toHaveURL(/q=NeverMatchAgain/);
  await expect(input).toHaveValue('NeverMatchAgain');
  await expect(input).toBeFocused();
});

test('search announces pending loader and settles after deterministic response release', async ({
  page
}) => {
  await player(page);
  let release!: () => void;
  let signalRequest!: () => void;
  const responseGate = new Promise<void>((resolve) => (release = resolve));
  const requestSeen = new Promise<void>((resolve) => (signalRequest = resolve));
  await page.route(
    /\/_serverFn\/6cf6671334014b970362dc54c0cce26a91d4da36e41403af07a6c0cf2750fa7d(?:\?.*)?$/,
    async (route) => {
      signalRequest();
      await responseGate;
      await route.continue();
    }
  );
  const input = page.getByRole('searchbox', { name: en.communityOnboarding.searchLabel });
  await input.fill(`Pending${crypto.randomUUID().slice(0, 6)}`);
  await requestSeen;
  const main = page.getByRole('main');
  await expect(main.getByRole('status')).toHaveText(en.communityOnboarding.searchLoading);
  await expect(page.locator('div[aria-busy="true"]')).toHaveCount(1);
  expect(
    await main.getByRole('status').evaluate((status) => status.closest('[aria-busy="true"]'))
  ).toBeNull();
  await expect(page.getByText(en.communityOnboarding.emptySearch)).toHaveCount(0);
  await expect(input).toBeEnabled();
  await expect(input).toBeFocused();
  release();
  await expect(page.locator('[aria-busy="false"]')).toHaveCount(1);
  await expect(main.getByRole('status')).not.toHaveText(en.communityOnboarding.searchLoading);
});

test('retry reports pending, blocks duplicate invalidation, and recovers from one controlled failure', async ({
  page
}) => {
  await player(page);
  let calls = 0;
  let release!: () => void;
  let signalRetry!: () => void;
  const retryGate = new Promise<void>((resolve) => (release = resolve));
  const retrySeen = new Promise<void>((resolve) => (signalRetry = resolve));
  await page.route(
    /\/_serverFn\/6cf6671334014b970362dc54c0cce26a91d4da36e41403af07a6c0cf2750fa7d(?:\?.*)?$/,
    async (route) => {
      calls++;
      if (calls === 1) {
        await route.fulfill({ status: 500, body: 'controlled loader failure' });
        return;
      }
      signalRetry();
      await retryGate;
      await route.continue();
    }
  );
  const input = page.getByRole('searchbox', { name: en.communityOnboarding.searchLabel });
  await input.fill(`Retry${crypto.randomUUID().slice(0, 6)}`);
  const main = page.getByRole('main');
  await expect(main.getByRole('alert')).toHaveText(en.communityOnboarding.loadFailed);
  const retry = page.getByRole('button', { name: en.communityOnboarding.retry });
  await retry.click();
  await retrySeen;
  await expect(main.getByRole('status')).toHaveText(en.communityOnboarding.searchLoading);
  await expect(page.locator('div[aria-busy="true"]')).toHaveCount(1);
  await expect(retry).toBeDisabled();
  release();
  await expect(page.locator('[aria-busy="false"]')).toHaveCount(1);
  await expect(main.getByRole('alert')).toHaveCount(0);
  expect(calls).toBe(2);
});

test('successful create resets after browser Back and create re-entry', async ({ page }) => {
  await player(page);
  const search = page.getByRole('searchbox', { name: en.communityOnboarding.searchLabel });
  await search.fill('Madrid');
  await expect(page).toHaveURL(/q=Madrid/);
  await page.getByRole('button', { name: en.communityOnboarding.createEntry }).click();
  await page.getByLabel(en.communityOnboarding.nameLabel).fill(`First ${crypto.randomUUID()}`);
  await page.getByRole('button', { name: en.communityOnboarding.createSubmit }).click();
  await expect(page.getByText(en.communityOnboarding.created)).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue('Madrid');
  await page.getByRole('button', { name: en.communityOnboarding.createEntry }).click();
  await expect(page.getByLabel(en.communityOnboarding.nameLabel)).toHaveValue('');
  await expect(
    page.getByRole('button', { name: en.communityOnboarding.createSubmit })
  ).toBeVisible();
  await expect(page.getByText(en.communityOnboarding.created)).toHaveCount(0);
});

test('browser Back restores settled query after Create consumes a pending search edit', async ({
  page
}) => {
  await player(page);
  const search = page.getByRole('searchbox', { name: en.communityOnboarding.searchLabel });
  await search.fill('Mad');
  await expect(page).toHaveURL(/\?q=Mad$/);
  await search.fill('Madrid');
  await page.getByRole('button', { name: en.communityOnboarding.createEntry }).click();
  await expect(page).toHaveURL(/\?q=Madrid&view=create$/);
  await expect(
    page.getByRole('heading', { name: en.communityOnboarding.createLead })
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\?q=Mad$/);
  await expect(search).toHaveValue('Mad');
  await page.waitForTimeout(400);
  await expect(page).toHaveURL(/\?q=Mad$/);
  await expect(search).toHaveValue('Mad');
});

test('guest and incomplete users cannot read discovery or create', async ({ page }) => {
  await page.goto('/onboarding/community?view=create');
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/onboarding/account');
  await waitForHydratedPage(page);
  const email = page.locator('#signup-email');
  await expect(email).toBeEnabled();
  await email.fill(
    `incomplete-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@test.local`
  );
  await page.getByLabel(en.auth.signupPasswordLabel).fill('Password123!');
  await submitAndWaitForAuthDestination(page, /\/onboarding$/, () =>
    page.getByRole('button', { name: en.auth.signupSubmit }).click()
  );
  await page.goto('/onboarding/community?q=Madrid');
  await expect(page).toHaveURL(/\/onboarding$/);
});

test('profile save reaches discovery, skip makes no membership and direct access remains open', async ({
  page
}) => {
  const email = await player(page);
  await expect(page.getByRole('heading', { name: en.communityOnboarding.lead })).toBeVisible();
  await page.getByRole('button', { name: en.communityOnboarding.skip }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const client = localClient();
  const session = await client.auth.signInWithPassword({ email, password: 'Password123!' });
  expect(session.error).toBeNull();
  const membership = await client.from('community_members').select('id');
  expect(membership.error).toBeNull();
  expect(membership.data).toEqual([]);
  await page.goto('/onboarding/community?view=create');
  await expect(
    page.getByRole('heading', { name: en.communityOnboarding.createLead })
  ).toBeVisible();
});

test('discovery Back and Finish use the validated return path, never history', async ({ page }) => {
  await player(page);
  // Default: the dashboard; deep link: the validated next; unsafe next: back to the default.
  for (const [search, destination, control] of [
    ['', /\/dashboard$/, 'back'],
    ['?next=%2Fmatches%2Fmy', /\/matches\/my$/, 'back'],
    ['?next=%2F%2Fevil.example', /\/dashboard$/, 'back'],
    ['?next=%2Fmatches%2Fmy', /\/matches\/my$/, 'finish']
  ] as const) {
    await page.goto(`/onboarding/community${search}`);
    await waitForHydratedPage(page);
    await page
      .getByRole('button', {
        name:
          control === 'back' ? en.communityOnboarding.discoveryBack : en.communityOnboarding.done
      })
      .click();
    await expect(page).toHaveURL(destination);
  }
});

test('SSR and hydration preserve locale across both views at 320px', async ({ page }) => {
  await player(page);
  await page.setViewportSize({ width: 320, height: 844 });
  for (const locale of ['en', 'pt-BR', 'es'] as const) {
    const copy: LocaleCopy = JSON.parse(
      readFileSync(new URL(`../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
    );
    await page
      .context()
      .addCookies([{ name: 'locale', value: locale, url: 'http://127.0.0.1:4173' }]);
    for (const path of ['/onboarding/community', '/onboarding/community?view=create']) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      const title = path.includes('create')
        ? copy.communityOnboarding.createLead
        : copy.communityOnboarding.lead;
      await assertRawLocale(page, response, locale, title);
      await waitForHydratedPage(page);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320
      );
    }
  }
});

test('raw locale oracle rejects English SSR even when live DOM is Portuguese', async ({ page }) => {
  await page.setContent('<html lang="pt-BR"><body><h1>Comunidades</h1></body></html>');
  await expect(
    assertRawMarkupLocale(
      page,
      '<html lang="en"><body><h1>Communities</h1></body></html>',
      'pt-BR',
      'Comunidades'
    )
  ).rejects.toThrow();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  await expect(page.locator('h1')).toHaveText('Comunidades');
});

test('optional labels stay visible and inputs remain usable at 320px in every locale', async ({
  page
}) => {
  await player(page);
  await page.setViewportSize({ width: 320, height: 844 });
  for (const locale of ['en', 'pt-BR', 'es'] as const) {
    const copy: LocaleCopy = JSON.parse(
      readFileSync(new URL(`../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
    );
    await page
      .context()
      .addCookies([{ name: 'locale', value: locale, url: 'http://127.0.0.1:4173' }]);
    await page.goto('/onboarding/community?view=create');
    await waitForHydratedPage(page);
    for (const [id, label] of [
      ['community-description', copy.communityOnboarding.descriptionLabel],
      ['community-city', copy.communityOnboarding.cityLabel]
    ] as const) {
      const input = page.locator(`#${id}`);
      const associated = page.getByText(label, { exact: true });
      await input.fill('Entered value');
      await expect(associated).toBeVisible();
      await expect(input).toHaveAttribute('id', id);
      await expect(associated).toHaveAttribute('for', id);
      const measured = await input.evaluate((node) => {
        const inputRect = node.getBoundingClientRect();
        const fieldLabel = document.querySelector(`label[for="${node.id}"]`)!;
        const labelRect = fieldLabel.getBoundingClientRect();
        return {
          inputHeight: inputRect.height,
          overlap: labelRect.bottom > inputRect.top + inputRect.height / 2
        };
      });
      expect(measured.inputHeight).toBeGreaterThanOrEqual(44);
      expect(measured.overlap).toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320
    );
  }
});

test('create path validates then creates real public and private communities', async ({ page }) => {
  await player(page);
  await page.getByRole('button', { name: en.communityOnboarding.createEntry }).click();
  await expect(page).toHaveURL(/view=create/);
  await page.reload();
  await waitForHydratedPage(page);
  await page.getByRole('button', { name: en.communityOnboarding.createSubmit }).click();
  await expect(page.getByText(en.communityOnboarding.invalidName)).toBeVisible();
  const name = `Onboarding ${crypto.randomUUID()}`;
  await page.getByLabel(en.communityOnboarding.nameLabel).fill(name);
  await page.getByRole('radio', { name: /Private/ }).click();
  await page.getByRole('button', { name: en.communityOnboarding.createSubmit }).click();
  await expect(page.getByText(en.communityOnboarding.created)).toBeVisible();
  await page.getByRole('button', { name: en.communityOnboarding.finish }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/onboarding/community?q=${encodeURIComponent(name)}`);
  await expect(page.getByText(en.communityOnboarding.emptySearch)).toBeVisible();
  await page.goto('/onboarding/community?view=create');
  await waitForHydratedPage(page);
  await page.getByLabel(en.communityOnboarding.nameLabel).fill(`Open ${crypto.randomUUID()}`);
  await page.getByRole('button', { name: en.communityOnboarding.createSubmit }).click();
  await expect(page.getByText(en.communityOnboarding.created)).toBeVisible();
});

test('city search finds real public community; join follows instant vs approval policy', async ({
  browser
}) => {
  const creator = await browser.newPage();
  const joiner = await browser.newPage();
  try {
    const creatorEmail = await player(creator);
    const city = `City${crypto.randomUUID().slice(0, 8)}`;
    const client = localClient();
    const session = await client.auth.signInWithPassword({
      email: creatorEmail,
      password: 'Password123!'
    });
    expect(session.error).toBeNull();
    const ids: string[] = [];
    for (const policy of ['instant', 'admin_approval'] as const) {
      // Short single-line names keep both discovery cards at the designed dSEX3 geometry
      // (one 19px title row inside the 142px card). A wrapped random-UUID name would
      // overflow the designed card height and shift every probe below it, measuring content
      // overflow instead of the frame.
      const created = await client.rpc('create_community', {
        p_name: `${policy === 'instant' ? 'Instant' : 'Approval'} ${city}`,
        p_city_label: city,
        p_visibility: 'public',
        p_join_policy: policy
      });
      expect(created.error).toBeNull();
      ids.push(created.data);
    }
    const joinerEmail = await player(joiner);
    await joiner.getByRole('searchbox', { name: en.communityOnboarding.searchLabel }).fill(city);
    await expect(joiner).toHaveURL(/q=City/);
    await expect(joiner.getByText(`${city} · ${en.communityOnboarding.openJoin}`)).toBeVisible();
    const cards = joiner
      .locator('[data-community-screen="discovery"] [aria-busy="false"] > div')
      .filter({ has: joiner.getByRole('heading', { level: 2 }) });
    await expect(cards).toHaveCount(2);
    for (const card of await cards.all()) {
      await geometry(card, { x: 20, width: 350 });
      const [action, title] = await Promise.all([
        card.getByRole('button').boundingBox(),
        card.getByRole('heading', { level: 2 }).boundingBox()
      ]);
      expect(action!.height).toBeGreaterThanOrEqual(52);
      expect(title!.x).toBeGreaterThan(34);
      expect(action!.x).toBeGreaterThan(title!.x);
    }
    await joiner.getByRole('button', { name: en.communityOnboarding.join }).click();
    await expect(joiner.getByText(en.communityOnboarding.joined)).toBeVisible();
    await joiner.getByRole('button', { name: en.communityOnboarding.requestToJoin }).click();
    await expect(joiner.getByText(en.communityOnboarding.requestPending)).toBeVisible();
    const membershipClient = localClient();
    const memberSession = await membershipClient.auth.signInWithPassword({
      email: joinerEmail,
      password: 'Password123!'
    });
    expect(memberSession.error).toBeNull();
    const memberships = await membershipClient
      .from('community_members')
      .select('community_id,status')
      .in('community_id', ids);
    expect(memberships.error).toBeNull();
    expect(memberships.data).toEqual(
      expect.arrayContaining([
        { community_id: ids[0], status: 'active' },
        { community_id: ids[1], status: 'pending' }
      ])
    );
  } finally {
    await creator.close();
    await joiner.close();
  }
});
