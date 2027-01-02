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
    side: string;
    sideLeftShort: string;
    save: string;
  };
  communityOnboarding: { [key: string]: string } & {
    lead: string;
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
    invalidName: string;
  };
  communityFind: { title: string; joined: string; requested: string; youAreIn: string };
  communitySwitcher: { title: string; find: string };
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
  await page.getByLabel(en.auth.signupPasswordLabel, { exact: true }).fill('Password123!');
  await submitAndWaitForAuthDestination(page, /\/onboarding$/, () =>
    page.getByRole('button', { name: en.auth.signupSubmit }).click()
  );
  await waitForHydratedPage(page);
  await page.getByLabel(en.onboarding.name).fill('Discovery Player');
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

test('a player finds a community, joins it, opens it and switches back', async ({ browser }) => {
  const creator = await browser.newPage();
  const joiner = await browser.newPage();
  try {
    const create = async (email: string, name: string) => {
      const client = localClient();
      const session = await client.auth.signInWithPassword({ email, password: 'Password123!' });
      expect(session.error).toBeNull();
      const created = await client.rpc('create_community', {
        p_name: name,
        p_visibility: 'public',
        p_join_policy: 'instant'
      });
      expect(created.error).toBeNull();
    };
    const suffix = crypto.randomUUID().slice(0, 8);
    const own = `Home ${suffix}`;
    const found = `Found ${suffix}`;
    await create(await player(creator), found);
    await create(await player(joiner), own);

    const switchFrom = async (name: string) => {
      await joiner.getByRole('button', { name: `${name}, switch community` }).click();
      return joiner.getByRole('dialog', { name: en.communitySwitcher.title });
    };
    // The page counts a membership from `valid_from`, which the database stamps with its own clock.
    // A database a few milliseconds ahead hides one created just now, so read the page again.
    await expect(async () => {
      await joiner.goto('/community');
      await expect(joiner.getByRole('heading', { level: 1, name: own })).toBeVisible({
        timeout: 2000
      });
    }).toPass();
    await waitForHydratedPage(joiner);
    const sheet = await switchFrom(own);
    await sheet.getByRole('link', { name: en.communitySwitcher.find }).click();
    await expect(
      joiner.getByRole('heading', { level: 1, name: en.communityFind.title })
    ).toBeVisible();
    await joiner.getByRole('searchbox', { name: en.communityOnboarding.searchLabel }).fill(found);
    await joiner.getByRole('button', { name: `Join ${found}` }).click();
    await expect(joiner.getByText(en.communityFind.youAreIn)).toBeVisible();
    await joiner.getByRole('link', { name: `Go to ${found}` }).click();
    await expect(joiner.getByRole('heading', { level: 1, name: found })).toBeVisible();
    await (await switchFrom(found)).getByRole('button', { name: own }).click();
    await expect(joiner.getByRole('heading', { level: 1, name: own })).toBeVisible();
  } finally {
    await creator.close();
    await joiner.close();
  }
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
    await expect(joiner.getByText(`${city} · 1 member`)).toHaveCount(2);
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
      expect(action!.height).toBeGreaterThanOrEqual(44);
      expect(title!.x).toBeGreaterThan(34);
      expect(action!.x).toBeGreaterThan(title!.x);
    }
    await joiner.getByRole('button', { name: `Join Instant ${city}` }).click();
    await expect(joiner.getByText(en.communityFind.joined, { exact: true })).toBeVisible();
    await joiner.getByRole('button', { name: `Request to join Approval ${city}` }).click();
    await expect(joiner.getByText(en.communityFind.requested, { exact: true })).toBeVisible();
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
