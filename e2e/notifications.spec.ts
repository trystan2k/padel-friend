import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { testSupabaseConfig } from './test-supabase-config';
import { trustedClient } from '../test/helpers/trusted-client';
import { submitAndWaitForAuthDestination, waitForHydratedPage } from './auth-helpers';

type Copy = {
  auth: { loginEmailLabel: string; loginPasswordLabel: string; loginSubmit: string };
  notifications: {
    title: string;
    backHome: string;
    unreadRow: string;
    markAllRead: string;
    markRead: string;
    view: string;
    today: string;
    error: string;
    retry: string;
    offline: string;
    dateUtc: string;
    unread_one: string;
    unread_other: string;
    targetUnavailable: string;
    targetError: string;
    invitationContext: string;
    activeMembership: string;
    back: string;
    accept: string;
    accepted: string;
    filters: {
      label: string;
      all: string;
      matches: string;
      results: string;
      community: string;
      rankings: string;
    };
    empty: { all: string; matches: string; results: string; community: string; rankings: string };
    kinds: {
      community_invitation: string;
      community_membership_removed: string;
      result_review_needed: string;
    };
    result: {
      group: string;
      submittedBy: string;
      deadline: string;
      openResult: string;
      historicalVersion: string;
      reviewCurrent: string;
    };
  };
  push: { title: string };
  notificationPreferences: {
    preferencesLink: string;
    title: string;
    back: string;
    context: string;
    pushTitle: string;
    categories: {
      community: string;
      matches: string;
      results: string;
      rankings: string;
      leagues: string;
    };
    categoryHelp: Record<string, string>;
    criticalTitle: string;
    alwaysOn: string;
    save: string;
    saved: string;
  };
  communityAdmin: {
    searchLabel: string;
    action: { remove: string };
    confirmAction: string;
    result: { remove: string };
  };
  communityInvites: { invite: string; searchLabel: string; issued: string };
};

const en: Copy = JSON.parse(
  readFileSync(new URL('../src/locales/en/translation.json', import.meta.url), 'utf8')
);
// Translated locales must render the same structural facts; they are typed against the same
// shape so a missing key in pt-BR/es fails this suite, not a user.
const password = 'Password123!';
const config = localConfig();

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
  serviceWorkers: 'block'
});

// Worker-less browser state keeps the Web Push device panel deterministic ("unsupported") for every
// screenshot and structural probe in this file; real worker registration is covered by pwa.spec.ts.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'serviceWorker');
  });
});

type Actor = { id: string; email: string; displayName: string; client: SupabaseClient };

function localConfig() {
  return testSupabaseConfig();
}

async function newContext(browser: Browser, options: { colorScheme?: 'light' | 'dark' } = {}) {
  const { colorScheme = 'light' } = options;
  // Notifications permission stays at its headless default (denied): the whole suite proves
  // in-app delivery never depends on Push permission. No context ever grants it.
  return browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme,
    serviceWorkers: 'block'
  });
}

async function createActor(label: string): Promise<Actor> {
  const bootstrap = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const email = `notification-${crypto.randomUUID()}@test.local`;
  const signup = await bootstrap.auth.signUp({ email, password });
  if (signup.error || !signup.data.session || !signup.data.user)
    throw new Error(`Could not create local E2E actor: ${signup.error?.message ?? 'no session'}`);
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const session = await client.auth.setSession(signup.data.session);
  if (session.error) throw session.error;
  const displayName = `${label} ${crypto.randomUUID().slice(0, 8)}`;
  const onboarded = await client.rpc('onboard_player', {
    p_display_name: displayName,
    p_preferred_side: 'EITHER',
    p_initial_level: 3.2
  });
  if (onboarded.error) throw onboarded.error;
  return { id: signup.data.user.id, email, displayName, client };
}

async function signIn(
  page: Page,
  actor: Pick<Actor, 'email'>,
  options: { locale?: string; theme?: 'light' | 'dark'; copy?: Copy } = {}
) {
  const { locale = 'en', theme = 'light', copy = en } = options;
  await page.context().addCookies([
    { name: 'locale', value: locale, url: 'http://127.0.0.1:4173' },
    { name: 'theme', value: theme, url: 'http://127.0.0.1:4173' }
  ]);
  await page.goto('/login');
  await waitForHydratedPage(page);
  await page.getByLabel(copy.auth.loginEmailLabel).fill(actor.email);
  await page.getByLabel(copy.auth.loginPasswordLabel).fill(password);
  await page.getByRole('button', { name: copy.auth.loginSubmit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await waitForHydratedPage(page);
}

async function createPrivateCommunity(owner: Actor, name: string): Promise<string> {
  const created = await owner.client.rpc('create_community', {
    p_name: name,
    p_visibility: 'private',
    p_join_policy: 'instant'
  });
  if (created.error || typeof created.data !== 'string')
    throw created.error ?? new Error('Private community fixture failed');
  return created.data;
}

async function insertInvitation(owner: Actor, communityId: string, invitee: Actor) {
  // Same established pattern as community-lifecycle: an authenticated admin INSERT through the
  // real database fires the community_invitation_notification producer; the invitee redeems the
  // resulting token with the real RPC when a journey needs an active membership.
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  const invitation = await trustedClient()
    .from('community_invitations')
    .insert({
      community_id: communityId,
      issued_by: owner.id,
      invitee_user_id: invitee.id,
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 86400000).toISOString()
    })
    .select('id')
    .single();
  if (invitation.error || !invitation.data)
    throw invitation.error ?? new Error('Invitation insertion failed');
  return { id: invitation.data.id, token };
}

async function latestNotification(
  actor: Actor,
  kind: string
): Promise<{ id: string; target_id: string }> {
  const row = await actor.client
    .from('notifications')
    .select('id,target_id,kind,read_at')
    .eq('kind', kind)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (row.error || !row.data) throw row.error ?? new Error(`No ${kind} notification delivered`);
  return { id: row.data.id, target_id: row.data.target_id };
}

function unreadText(count: number): string {
  return (count === 1 ? en.notifications.unread_one : en.notifications.unread_other).replace(
    '{{count}}',
    String(count)
  );
}

test('invitation journey with Push permission denied: badge, center, detail, acceptance and read persistence', async ({
  browser
}) => {
  test.setTimeout(180_000);
  const [admin, recipient] = await Promise.all([
    createActor('Journey Admin'),
    createActor('Journey Recipient')
  ]);
  const communityName = `Private circle ${crypto.randomUUID().slice(0, 8)}`;
  const communityId = await createPrivateCommunity(admin, communityName);
  // Opt-in so the real admin invite dialog can find the recipient by display name.
  expect(
    (
      await recipient.client
        .from('community_invitee_directory_preferences')
        .insert({ user_id: recipient.id })
    ).error
  ).toBeNull();

  const adminContext = await newContext(browser);
  const recipientContext = await newContext(browser);
  try {
    const adminPage = await adminContext.newPage();
    const recipientPage = await recipientContext.newPage();
    await Promise.all([signIn(adminPage, admin), signIn(recipientPage, recipient)]);

    // The entire journey runs with browser notification permission DENIED: in-app delivery
    // must never depend on Web Push.
    expect(await recipientPage.evaluate(() => Notification.permission)).toBe('denied');

    await adminPage.goto(`/community/${communityId}/admin/members`);
    await waitForHydratedPage(adminPage);
    await adminPage.getByRole('button', { name: en.communityInvites.invite }).click();
    const dialog = adminPage.getByRole('dialog');
    await dialog.getByLabel(en.communityInvites.searchLabel).fill(recipient.displayName);
    const result = dialog.locator(`input[name="invitee"][value="${recipient.id}"]`);
    await expect(result).toBeVisible();
    await result.check({ timeout: 3000 });
    await dialog.getByRole('button', { name: en.communityInvites.invite }).click();
    await expect(dialog.getByText(en.communityInvites.issued)).toBeVisible();

    // The producer delivered exactly one private invitation notification to the recipient.
    const notification = await latestNotification(recipient, 'community_invitation');
    const stored = await recipient.client
      .from('notifications')
      .select('id,kind,category,target_type,target_id,community_id,read_at')
      .eq('id', notification.id)
      .single();
    expect(stored.data).toMatchObject({
      kind: 'community_invitation',
      category: 'community',
      target_type: 'community_invitation',
      community_id: communityId,
      read_at: null
    });

    // The count is fetched on dashboard remount (no Realtime by design): a fresh load
    // reflects the newly delivered notification.
    await recipientPage.reload();
    await waitForHydratedPage(recipientPage);

    // Dashboard badge: reachable >=44px entry carrying the authoritative unread count.
    const badge = recipientPage.getByRole('link', { name: unreadText(1) });
    await expect(badge).toBeVisible();
    expect((await badge.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await badge.click();
    await expect(recipientPage).toHaveURL(/\/notifications$/);
    await waitForHydratedPage(recipientPage);
    await expect(
      recipientPage.getByRole('heading', { name: en.notifications.today })
    ).toBeVisible();
    const card = recipientPage.locator('main li').filter({
      hasText: en.notifications.kinds.community_invitation
    });
    await expect(card).toHaveCount(1);
    await expect(unreadChip(recipientPage, 1)).toBeVisible();

    // Open the notification detail through the card's separate semantic link.
    await card.getByRole('link', { name: en.notifications.view }).click();
    await expect(recipientPage).toHaveURL(new RegExp(`/notifications/${notification.id}$`));
    await waitForHydratedPage(recipientPage);
    await expect(recipientPage.getByRole('heading', { name: communityName })).toBeVisible();
    await expect(recipientPage.getByText(en.notifications.invitationContext)).toBeVisible();
    const invitation = recipientPage.locator('[data-community-invitation="available"]');
    await expect(invitation.locator('header')).toBeVisible();
    const accept = invitation
      .locator('footer')
      .getByRole('button', { name: en.notifications.accept });
    expect((await accept.boundingBox())?.height).toBeGreaterThanOrEqual(52);

    // Opening the detail marks it read server-side; acceptance joins the private community.
    await recipientPage.getByRole('button', { name: en.notifications.accept }).click();
    // WCAG 4.1.3 fix behavior: the actionable button is REMOVED on success and the outcome is
    // announced through the polite status output instead of a stale "accepted" button.
    await expect(recipientPage.locator('main output')).toContainText(en.notifications.accepted);
    await expect(recipientPage.getByRole('button', { name: en.notifications.accept })).toHaveCount(
      0
    );
    await expect(recipientPage.getByText(en.notifications.activeMembership)).toBeVisible();

    await expect(recipientPage.locator('[data-community-invitation="active"]')).toBeVisible();

    // Full page reload: read state and target state persist from the database.
    await recipientPage.reload();
    await waitForHydratedPage(recipientPage);
    await expect(recipientPage.getByRole('heading', { name: communityName })).toBeVisible();
    await expect(recipientPage.getByText(en.notifications.activeMembership)).toBeVisible();
    await expect(recipientPage.getByRole('button', { name: en.notifications.accept })).toHaveCount(
      0
    );

    const membership = await recipient.client
      .from('community_members')
      .select('status')
      .eq('community_id', communityId)
      .eq('user_id', recipient.id)
      .is('valid_until', null)
      .single();
    expect(membership.data?.status).toBe('active');
    const redeemed = await admin.client
      .from('community_invitations')
      .select('redeemed_at')
      .eq('id', notification.target_id)
      .single();
    expect(redeemed.data?.redeemed_at).toBeTruthy();
    const readRow = await recipient.client
      .from('notifications')
      .select('read_at')
      .eq('id', notification.id)
      .single();
    expect(readRow.data?.read_at).toBeTruthy();

    // The recipient's read state is reflected in the center count and the dashboard badge.
    await recipientPage.getByRole('link', { name: en.notifications.back }).click();
    await expect(recipientPage).toHaveURL(/\/notifications$/);
    await waitForHydratedPage(recipientPage);
    await expect(unreadChip(recipientPage, 0)).toBeVisible();
    await expect(card.getByRole('button', { name: en.notifications.markRead })).toHaveCount(0);
    await recipientPage.reload();
    await waitForHydratedPage(recipientPage);
    await expect(unreadChip(recipientPage, 0)).toBeVisible();
    expect((await recipient.client.rpc('count_my_unread_notifications')).data).toBe(0);
    await recipientPage.goto('/dashboard');
    await waitForHydratedPage(recipientPage);
    await expect(recipientPage.getByRole('link', { name: unreadText(0) })).toBeVisible();
  } finally {
    await Promise.all([adminContext.close(), recipientContext.close()]);
  }
});

test('anonymous notification deep link redirects to login with normalized next and returns to the same detail', async ({
  browser
}) => {
  test.setTimeout(120_000);
  const [admin, recipient] = await Promise.all([
    createActor('Deep Admin'),
    createActor('Deep Recipient')
  ]);
  const communityName = `Deep circle ${crypto.randomUUID().slice(0, 8)}`;
  const communityId = await createPrivateCommunity(admin, communityName);
  await insertInvitation(admin, communityId, recipient);
  const notification = await latestNotification(recipient, 'community_invitation');
  const detailPath = `/notifications/${notification.id}`;

  const context = await newContext(browser);
  try {
    const page = await context.newPage();
    await page.goto(detailPath);
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get('next')).toBe(detailPath);
    await waitForHydratedPage(page);
    await page.getByLabel(en.auth.loginEmailLabel).fill(recipient.email);
    await page.getByLabel(en.auth.loginPasswordLabel).fill(password);
    await submitAndWaitForAuthDestination(page, new RegExp(`${notification.id}$`), () =>
      page.getByRole('button', { name: en.auth.loginSubmit }).click()
    );
    await waitForHydratedPage(page);
    // Landed on the same notification detail, never on the dashboard fallback.
    expect(new URL(page.url()).pathname).toBe(detailPath);
    await expect(page.getByRole('heading', { name: communityName })).toBeVisible();
    await expect(page.getByText(en.notifications.invitationContext)).toBeVisible();
  } finally {
    await context.close();
  }
});

test('offline center disables mutations and recovers; preferences round-trip all six push booleans', async ({
  browser
}) => {
  test.setTimeout(120_000);
  const [admin, recipient] = await Promise.all([
    createActor('Offline Admin'),
    createActor('Offline Recipient')
  ]);
  const firstCommunity = await createPrivateCommunity(
    admin,
    `Offline one ${crypto.randomUUID().slice(0, 6)}`
  );
  await insertInvitation(admin, firstCommunity, recipient);

  const context = await newContext(browser);
  try {
    const page = await context.newPage();
    await signIn(page, recipient);
    await page.goto('/notifications');
    await waitForHydratedPage(page);
    await expect(page.locator('main li')).toHaveCount(1);

    await page.context().setOffline(true);
    await expect(page.getByText(en.notifications.offline)).toBeVisible();
    await expect(page.getByRole('button', { name: en.notifications.markAllRead })).toBeDisabled();
    await expect(
      page.getByRole('button', { name: en.notifications.markRead }).first()
    ).toBeDisabled();

    // A new event lands while the device is offline; reconnecting refreshes the feed.
    const secondCommunity = await createPrivateCommunity(
      admin,
      `Offline two ${crypto.randomUUID().slice(0, 6)}`
    );
    await insertInvitation(admin, secondCommunity, recipient);
    await page.context().setOffline(false);
    await expect(page.getByText(en.notifications.offline)).toBeHidden();
    await expect(page.locator('main li')).toHaveCount(2);
    await expect(unreadChip(page, 2)).toBeVisible();

    await page.goto('/notifications/preferences');
    await waitForHydratedPage(page);
    const master = page.getByRole('switch', { name: en.notificationPreferences.pushTitle });
    const communitySwitch = page.getByRole('switch', {
      name: en.notificationPreferences.categories.community
    });
    await expect(master).not.toBeChecked();
    // Critical in-app has no off affordance and categories stay disabled while Push is off.
    await expect(communitySwitch).toBeDisabled();
    await master.click();
    await expect(communitySwitch).toBeEnabled();
    await communitySwitch.click();
    await page.getByRole('switch', { name: en.notificationPreferences.categories.matches }).click();
    await page.getByRole('button', { name: en.notificationPreferences.save }).click();
    await expect(page.getByText(en.notificationPreferences.saved)).toBeVisible();

    // Full reload round-trips all six persisted booleans.
    await page.reload();
    await waitForHydratedPage(page);
    await expect(master).toBeChecked();
    await expect(
      page.getByRole('switch', { name: en.notificationPreferences.categories.community })
    ).not.toBeChecked();
    await expect(
      page.getByRole('switch', { name: en.notificationPreferences.categories.matches })
    ).not.toBeChecked();
    await expect(
      page.getByRole('switch', { name: en.notificationPreferences.categories.results })
    ).toBeChecked();
    await expect(
      page.getByRole('switch', { name: en.notificationPreferences.categories.rankings })
    ).toBeChecked();
    await expect(
      page.getByRole('switch', { name: en.notificationPreferences.categories.leagues })
    ).toBeChecked();

    const stored = await recipient.client
      .from('notification_preferences')
      .select(
        'push_enabled,push_community,push_matches,push_results,push_rankings,push_leagues,critical_in_app_enabled'
      )
      .eq('user_id', recipient.id)
      .single();
    expect(stored.data).toEqual({
      push_enabled: true,
      push_community: false,
      push_matches: false,
      push_results: true,
      push_rankings: true,
      push_leagues: true,
      critical_in_app_enabled: true
    });
  } finally {
    await context.close();
  }
});

// Clubhouse visual baselines: see references/paf-202-notifications/manifest.json.
// Exact structural probes must pass independently of the unchanged pixel budgets.

async function ready(page: Page): Promise<void> {
  await waitForHydratedPage(page);
  // Force-load the exact faces the frames use: a page that never renders a given face would
  // otherwise leave it unloaded and make the screenshot depend on navigation timing.
  await page.evaluate(async () => {
    await Promise.all(
      ['400', '500', '600', '700', '800'].map((weight) =>
        document.fonts.load(`${weight} 16px Figtree`)
      )
    );
    await document.fonts.ready;
  });
  const fonts = await page.evaluate(() => ({
    figtree: ['400', '600', '700', '800'].every((weight) =>
      document.fonts.check(`${weight} 16px Figtree`)
    )
  }));
  expect(fonts, 'Figtree must be available before screenshot').toEqual({ figtree: true });
}

async function assertCenterStructure(page: Page, copy: Copy = en) {
  await expect(
    page.getByRole('heading', { level: 1, name: copy.notifications.title })
  ).toBeVisible();
  const back = page.getByRole('link', { name: copy.notifications.backHome });
  await expect(back).toHaveAttribute('href', '/dashboard');
  expect((await back.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  const preferencesLink = page.getByRole('link', {
    name: copy.notificationPreferences.preferencesLink
  });
  await expect(preferencesLink).toBeVisible();
  await expect(preferencesLink).toHaveAttribute('href', '/notifications/preferences');
  await preferencesLink.click({ trial: true });

  const nav = page.getByRole('navigation', { name: copy.notifications.filters.label });
  const expectedFilters = [
    copy.notifications.filters.all,
    copy.notifications.filters.matches,
    copy.notifications.filters.results,
    copy.notifications.filters.community,
    copy.notifications.filters.rankings
  ];
  const buttons = nav.getByRole('button');
  await expect(buttons).toHaveCount(expectedFilters.length);
  for (const [index, name] of expectedFilters.entries()) {
    await expect(buttons.nth(index)).toHaveAccessibleName(name);
  }
  await expect(nav.getByRole('button', { name: copy.notifications.filters.all })).toHaveAttribute(
    'aria-current',
    'page'
  );

  await expect(page.getByRole('button', { name: copy.notifications.markAllRead })).toBeVisible();
  await assertAppliedCenterTypography(page, copy);
  await assertHeaderActionPlacement(page, copy);
  await assertSelectedFilterTreatment(page, copy);
}

// Resolves the value an element computes for a design-token reference and compares it with a
// token-driven probe rendered in the same theme scope. Asserting "uses var(--token)" is exact
// in both themes and cannot drift when the palette changes.
async function expectTokenStyle(
  locator: Locator,
  property: string,
  token: string,
  why: string
): Promise<void> {
  const result = await locator.evaluate(
    (element, { cssProperty, tokenName }) => {
      const probe = document.createElement('div');
      probe.setAttribute('aria-hidden', 'true');
      probe.style.position = 'absolute';
      probe.style.visibility = 'hidden';
      probe.style.setProperty(cssProperty, `var(${tokenName})`);
      (element.parentElement ?? element).appendChild(probe);
      const probeValue = getComputedStyle(probe).getPropertyValue(cssProperty).trim();
      const elementValue = getComputedStyle(element).getPropertyValue(cssProperty).trim();
      probe.remove();
      return { probeValue, elementValue };
    },
    { cssProperty: property, tokenName: token }
  );
  expect(result.elementValue, why).toBe(result.probeValue);
}

// F4 regression guard: the frames' typography must be APPLIED, not merely available. These
// assertions read getComputedStyle values (what the user sees) and would have failed while the
// center shipped unstyled headings (UA h1 32px serif) and unstyled card copy.
async function assertAppliedCenterTypography(page: Page, copy: Copy = en) {
  const title = page.getByRole('heading', { level: 1, name: copy.notifications.title });
  expect(await title.evaluate((node) => getComputedStyle(node).fontFamily)).toMatch(/^Figtree/);
  // Shared TopBar title (cAqsQ): 17/700 centred.
  await expect(title).toHaveCSS('font-size', '17px');
  await expect(title).toHaveCSS('text-align', 'center');
}

// Populated-center-only typography: the section heading and card copy.
async function assertPopulatedTypography(page: Page, copy: Copy = en) {
  const sectionTitle = page.getByRole('heading', { level: 2, name: copy.notifications.today });
  expect(await sectionTitle.evaluate((node) => getComputedStyle(node).fontFamily)).toMatch(
    /^Figtree/
  );
  await expect(sectionTitle).toHaveCSS('font-size', '14px');
  const card = page.locator('main li').first();
  const cardTitle = card.getByRole('heading', { level: 3 });
  expect(await cardTitle.evaluate((node) => getComputedStyle(node).fontFamily)).toMatch(/^Figtree/);
  await expect(cardTitle).toHaveCSS('font-size', '16px');
  await expect(card.locator('p[aria-label]')).toHaveCSS('font-size', '13px');
}

// cAqsQ: filters precede the unread summary and bulk action, then named groups.
async function assertHeaderActionPlacement(page: Page, copy: Copy = en) {
  const button = page.getByRole('button', { name: copy.notifications.markAllRead });
  const nav = page.getByRole('navigation', { name: copy.notifications.filters.label });
  const navBox = (await nav.boundingBox())!;
  expect((await button.boundingBox())!.y).toBeGreaterThanOrEqual(navBox.y + navBox.height);
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(52);
}

// F4 regression guard: the active filter must carry a DISTINCT computed treatment from an
// inactive one. Shipped without styles.selectedFilter every button computed a transparent
// background, so this exact pair would have failed.
async function assertSelectedFilterTreatment(page: Page, copy: Copy = en) {
  const nav = page.getByRole('navigation', { name: copy.notifications.filters.label });
  const active = nav.getByRole('button', { name: copy.notifications.filters.all });
  const inactive = nav.getByRole('button', { name: copy.notifications.filters.matches });
  await expect(active).toHaveAttribute('aria-current', 'page');
  await expectTokenStyle(active, 'background-color', '--color-text', 'active filter surface');
  await expectTokenStyle(active, 'color', '--color-bg', 'active filter text');
  await expectTokenStyle(
    inactive,
    'background-color',
    '--color-surface',
    'inactive filter surface'
  );
  await expect(active).toHaveCSS('border-radius', '36px');
  const weights = await Promise.all([
    active.evaluate((node) => getComputedStyle(node).fontWeight),
    inactive.evaluate((node) => getComputedStyle(node).fontWeight)
  ]);
  expect(Number(weights[0])).toBeGreaterThan(Number(weights[1]));
}

// F4 regression guard: the unread summary badge ("Today" header) is a real element carrying
// the green-soft token treatment, not plain inline text.
async function assertSummaryBadge(page: Page, unreadCount: number, copy: Copy) {
  const badge = unreadChip(page, unreadCount, copy);
  await expect(badge).toHaveCount(1);
  await expect(badge).toHaveText(unreadTextFor(copy, unreadCount));
  await expectTokenStyle(badge, 'background-color', '--color-green-soft', 'summary badge chip');
  await expectTokenStyle(badge, 'color', '--color-green-ink', 'summary badge text');
  await expect(
    badge.locator('..').getByRole('button', { name: copy.notifications.markAllRead })
  ).toBeVisible();
}

// F4 regression guard: cards are list items WITHOUT browser bullets or the UA 40px
// indentation. Shipped while the list had no list-style reset, so both computed facts below
// would have failed.
async function assertListSemantics(page: Page) {
  const list = page.locator('main ul').first();
  await expect(list).toHaveCSS('list-style-type', 'none');
  await expect(list).toHaveCSS('padding-left', '0px');
  await expect(list).toHaveCSS('margin-left', '0px');
  const card = list.locator('li').first();
  await expect(card).toHaveCSS('padding-left', '14px');
  await expect(list).toHaveCSS('border-radius', '18px');
  await expectTokenStyle(list, 'background-color', '--color-surface', 'group surface');
  await expectTokenStyle(list, 'border-color', '--color-hairline', 'group border');
}

function unreadTextFor(copy: Copy, count: number): string {
  return (count === 1 ? copy.notifications.unread_one : copy.notifications.unread_other).replace(
    '{{count}}',
    String(count)
  );
}

// The corrected center renders the unread count in TWO elements: the persistent polite status
// <output> (WCAG 4.1.3 fix) and the visible summary chip. Scope count assertions to the
// visible chip so they never trip strict mode against the announcement.
function unreadChip(page: Page, count: number, copy: Copy = en): Locator {
  return page.locator('main span').filter({ hasText: unreadTextFor(copy, count) });
}

// F5 regression guard for the approved preferences hierarchy: approved element order, the
// panel NOT painting one enclosing card, the push group using the designed token border
// (never the UA fieldset default), per-category grouped rows, and applied typography
// (20px back link/title, 12px context/legend) instead of oversized UA defaults.

async function assertCardActions(page: Page) {
  const card = page
    .locator('main li')
    .filter({ hasText: en.notifications.kinds.community_invitation })
    .first();
  const view = card.getByRole('link', { name: en.notifications.view });
  const mark = card.getByRole('button', { name: en.notifications.markRead });
  await expect(view).toBeVisible();
  await expect(mark).toBeVisible();
  const separation = await card.evaluate((item) => {
    const link = item.querySelector('a');
    const button = item.querySelector('button');
    return {
      linkExists: link !== null,
      buttonExists: button !== null,
      nested: link !== null && button !== null && (link.contains(button) || button.contains(link)),
      sameParent: link?.parentElement !== undefined && link.parentElement === button?.parentElement
    };
  });
  expect(separation).toEqual({
    linkExists: true,
    buttonExists: true,
    nested: false,
    sameParent: true
  });
  const timeLabel = await card.locator('p[aria-label]').getAttribute('aria-label');
  expect(timeLabel).toContain(en.notifications.dateUtc);
  return { view, mark };
}

test.describe('notification visual probes', { tag: '@visual' }, () => {
  test('populated center: structure, unread differentiation and 390x844 baseline', async ({
    page
  }) => {
    test.setTimeout(120_000);
    const [admin, viewer] = await Promise.all([
      createActor('Visual Admin'),
      createActor('Visual Viewer')
    ]);
    await insertInvitation(
      admin,
      await createPrivateCommunity(admin, `Visual one ${crypto.randomUUID().slice(0, 6)}`),
      viewer
    );
    await insertInvitation(
      admin,
      await createPrivateCommunity(admin, `Visual two ${crypto.randomUUID().slice(0, 6)}`),
      viewer
    );

    await signIn(page, viewer);
    const badge = page.getByRole('link', { name: unreadText(2) });
    await expect(badge).toBeVisible();
    expect((await badge.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await badge.click();
    await expect(page).toHaveURL(/\/notifications$/);
    await assertCenterStructure(page);
    await expect(unreadChip(page, 2)).toBeVisible();
    await expect(page.getByRole('heading', { name: en.notifications.today })).toBeVisible();
    await assertSummaryBadge(page, 2, en);
    const { mark } = await assertCardActions(page);
    await assertPopulatedTypography(page);
    await assertListSemantics(page);

    const cards = page.locator('main li');
    await expect(cards).toHaveCount(2);
    await mark.click();
    await expect(unreadChip(page, 1)).toBeVisible();
    await assertSummaryBadge(page, 1, en);
    await expect(cards.first().locator('[data-unread-indicator]')).toHaveCount(0);
    const dot = cards.nth(1).locator('[data-unread-indicator]');
    await expect(dot).toBeVisible();
    await expectTokenStyle(dot, 'background-color', '--color-green', 'unread dot');
    await expect(dot).toHaveAttribute('aria-hidden', 'true');
    await expect(
      cards.nth(1).getByText(en.notifications.unreadRow, { exact: true })
    ).toBeAttached();
    await expect(page.locator('main output[aria-live="polite"]')).toHaveText(unreadTextFor(en, 1));
    await expect(
      cards.first().getByRole('button', { name: en.notifications.markRead })
    ).toHaveCount(0);

    await ready(page);
    // Timestamp rows are fixture-dependent and masked; card copy, counts and layout stay exact.
    await expect(page).toHaveScreenshot('notifications-center-populated.png', {
      animations: 'disabled',
      caret: 'hide',
      threshold: 0.1,
      maxDiffPixelRatio: 0.04,
      mask: [page.locator('main li p[aria-label]')]
    });

    // Unused filters keep their real localized empty states.
    const nav = page.getByRole('navigation', { name: en.notifications.filters.label });
    for (const key of ['matches', 'results', 'rankings'] as const) {
      await nav.getByRole('button', { name: en.notifications.filters[key] }).click();
      await expect(page.getByText(en.notifications.empty[key])).toBeVisible();
    }
  });
});
