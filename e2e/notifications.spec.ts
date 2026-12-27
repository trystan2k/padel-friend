import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { testSupabaseConfig } from './test-supabase-config';
import { trustedClient } from '../test/helpers/trusted-client';
import { submitAndWaitForAuthDestination, waitForHydratedPage } from './auth-helpers';
import { sql } from './matches-management-fixtures';
import { matchPhotoFixture } from '../test/helpers/match-photo-fixtures';

type Copy = typeof import('../src/locales/en/translation.json');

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
  await page.getByLabel(copy.auth.loginPasswordLabel, { exact: true }).fill(password);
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

/** An open match of a new public community with a pending request from a non-member. */
async function createPlaceRequest(organizer: Actor, requester: Actor): Promise<string> {
  const created = await organizer.client.rpc('create_community', {
    p_name: `Request circle ${crypto.randomUUID().slice(0, 8)}`,
    p_visibility: 'public',
    p_join_policy: 'instant'
  });
  if (created.error || typeof created.data !== 'string')
    throw created.error ?? new Error('Public community fixture failed');
  const eventId = crypto.randomUUID();
  const photo = matchPhotoFixture(created.data, eventId, organizer.id);
  await sql(`do $$ begin ${photo.sql}
    insert into public.match_events(id,community_id,created_by,starts_at,timezone,event_type,visibility,team_assignment_mode,venue_name,maps_url,photo_path,restriction_enabled,registration_cutoff_at)
    values ('${eventId}','${created.data}','${organizer.id}',now()+interval '10 days','UTC','friendly','community_open','POST_MATCH_TEAMS','Request court','https://maps.google.com/maps/place/request','${photo.path}',false,now()+interval '9 days');
    end $$;`);
  const submitted = await requester.client.rpc('submit_match_registration', {
    p_match_event_id: eventId
  });
  if (submitted.error) throw submitted.error;
  return eventId;
}

/** A plain unread notice that needs no answer, so it sits below "Needs you". */
async function insertRatingNotice(actor: Actor) {
  await sql(
    `select public.persist_notification('${actor.id}','rating.changed:${crypto.randomUUID()}','rating_changed','rankings','player_rating','${actor.id}',null)`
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
    const result = dialog.getByRole('radio', { name: recipient.displayName, exact: true });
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
      recipientPage.getByRole('heading', { name: en.notifications.needsYou })
    ).toBeVisible();
    const card = recipientPage.locator('main li').filter({
      hasText: en.notifications.kinds.community_invitation
    });
    await expect(card).toHaveCount(1);
    await expect(card.getByText(en.notifications.unreadRow)).toBeAttached();

    // An open invitation waits in "Needs you" with its own button.
    await card.getByRole('link', { name: en.notifications.actions.viewInvitation }).click();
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
    await expect(
      recipientPage.getByRole('region', { name: en.notifications.today }).locator('li')
    ).toHaveCount(1);
    await expect(card.getByText(en.notifications.unreadRow)).toHaveCount(0);
    expect((await recipient.client.rpc('count_my_unread_notifications')).data).toBe(0);
    await recipientPage.goto('/dashboard');
    await waitForHydratedPage(recipientPage);
    await expect(recipientPage.getByRole('link', { name: unreadText(0) })).toBeVisible();

    // The organizer answers a place request without leaving the list.
    const eventId = await createPlaceRequest(admin, recipient);
    await adminPage.goto('/notifications');
    await waitForHydratedPage(adminPage);
    const request = adminPage.getByRole('region', { name: en.notifications.needsYou });
    await request.getByRole('button', { name: en.notifications.actions.approve }).click();
    await expect(adminPage.locator('main output[data-announcement="answer"]')).toHaveText(
      en.notifications.answer.reserve.replace('{{name}}', recipient.displayName)
    );
    await expect(request).toHaveCount(0);
    const [registration] = await sql(
      `select lifecycle::text as lifecycle from public.match_event_registrations
         where match_event_id='${eventId}' and user_id='${recipient.id}'`
    );
    expect(registration?.['lifecycle']).toBe('accepted');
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
    await page.getByLabel(en.auth.loginPasswordLabel, { exact: true }).fill(password);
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
  await insertRatingNotice(recipient);

  const context = await newContext(browser);
  try {
    const page = await context.newPage();
    await signIn(page, recipient);
    await page.goto('/notifications');
    await waitForHydratedPage(page);
    await expect(page.locator('main li')).toHaveCount(2);

    await page.context().setOffline(true);
    await expect(page.getByText(en.notifications.offline)).toBeVisible();
    await expect(page.getByRole('button', { name: en.notifications.markAllRead })).toBeDisabled();
    await expect(
      page.getByRole('button', { name: en.notifications.actions.viewInvitation })
    ).toBeDisabled();

    // A new event lands while the device is offline; reconnecting refreshes the feed.
    const secondCommunity = await createPrivateCommunity(
      admin,
      `Offline two ${crypto.randomUUID().slice(0, 6)}`
    );
    await insertInvitation(admin, secondCommunity, recipient);
    await page.context().setOffline(false);
    await expect(page.getByText(en.notifications.offline)).toBeHidden();
    await expect(page.locator('main li')).toHaveCount(3);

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

test.describe('notification visual smoke', { tag: '@visual' }, () => {
  test('populated inbox at 390x844', async ({ page }) => {
    test.setTimeout(120_000);
    const [admin, viewer] = await Promise.all([
      createActor('Visual Admin'),
      createActor('Visual Viewer')
    ]);
    // Fixed names: they are part of the screenshot through the detail lines only.
    await insertInvitation(
      admin,
      await createPrivateCommunity(admin, `Visual one ${crypto.randomUUID().slice(0, 6)}`),
      viewer
    );
    await insertRatingNotice(viewer);

    await page.clock.setFixedTime(new Date());
    await signIn(page, viewer);
    await page.goto('/notifications');
    await ready(page);
    await expect(
      page.getByRole('heading', { level: 1, name: en.notifications.title })
    ).toBeVisible();
    await expect(page.getByRole('region', { name: en.notifications.needsYou })).toBeVisible();
    await expect(
      page.getByRole('region', { name: en.notifications.today }).getByRole('button', {
        name: en.notifications.markAllRead
      })
    ).toBeVisible();

    await expect(page).toHaveScreenshot('notifications-center-populated.png', {
      animations: 'disabled',
      caret: 'hide',
      threshold: 0.1,
      maxDiffPixelRatio: 0.04,
      // Row times depend on the current date.
      mask: [page.locator('main time')]
    });
  });
});
