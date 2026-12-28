import { serializeMatchFixtureSql, withDeadlockRetry } from './match-fixture-sql';
import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { spawnTestSql, testSupabaseConfig } from './test-supabase-config';
import { waitForHydratedPage } from './auth-helpers';

// PAF-76 functional E2E: real journeys for create/discover Match Events against the local
// loopback stack — publish through the UI wizard with a real image, notification delivery,
// visibility matrix, invitations, deep links, idempotent replays and validation rejections.
// Visual/screenshot coverage is a separate workstream and intentionally absent here.

type Copy = {
  auth: { loginEmailLabel: string; loginPasswordLabel: string; loginSubmit: string };
  matches: {
    navigationLabel: string;
    unavailable: string;
    error: string;
    retry: string;
    loading: string;
    loadMore: string;
    back: string;
    pills: { invitedBy: string };
    reply: { title: string; acceptName: string; reservePlace: string };
    empty: { available: string; past: string };
    badges: { invited: string; resultActionRequired: string };
    management: { actions: string; leave: string; edit: { title: string } };
    card: { photoAlt: string; pricePerPlayer: string };
    detail: {
      title: string;
      barTitle: string;
      visibility: { community_open: string; invite_only: string };
      creatorAccepted: string;
      invitationInfo: string;
      reserveNotice: string;
      share: string;
      shareUrl: string;
      viewCourtLocationFor: string;
    };
    teamMode: { PREDEFINED_TEAMS: string; POST_MATCH_TEAMS: string };
    type: { friendly: string; competitive: string };
  };
  matchCreate: {
    title: string;
    next: string;
    readyTitle: string;
    publish: string;
    steps: { players: string; teams: string };
    fields: {
      date: string;
      startTime: string;
      visibility: string;
      type: string;
      venueName: string;
      mapsUrl: string;
      price: string;
      currency: string;
      photo: string;
      maximumRegistrations: string;
      cutoff: string;
    };
    invitees: { search: string };
    players: {
      registration: string;
      registrationOptions: { community_open: string; invite_only: string };
    };
    photo: { remove: string };
    errors: {
      invalidInput: string;
      invalidMapsUrl: string;
      unsupportedCurrency: string;
      negativePrice: string;
      pastStart: string;
      invalidCutoff: string;
    };
  };
  notifications: {
    kinds: { match_event_published: string; match_event_invitation: string };
    match: { openEvent: string; invitedBy: string; venue: string };
  };
};

const en: Copy = JSON.parse(
  readFileSync(new URL('../src/locales/en/translation.json', import.meta.url), 'utf8')
);

const password = 'Password123!';
const config = localConfig();

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
  serviceWorkers: 'block'
});

type Actor = { id: string; email: string; displayName: string; client: SupabaseClient };

function localConfig() {
  return testSupabaseConfig();
}

function rand(): string {
  return crypto.randomUUID().slice(0, 8);
}

/** A real, decodable 1x1 PNG (70 bytes) — valid magic bytes and a real browser image. */
function matchPhoto(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
}

/** UTC calendar date offset by whole days; event instants resolve in the community UTC zone. */
function ymd(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

async function createActor(label: string, level = 3.2): Promise<Actor> {
  const bootstrap = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const email = `match-${crypto.randomUUID()}@test.local`;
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
    p_initial_level: level
  });
  if (onboarded.error) throw onboarded.error;
  return { id: signup.data.user.id, email, displayName, client };
}

async function newContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    serviceWorkers: 'block'
  });
}

async function signIn(page: Page, actor: Actor): Promise<void> {
  await page.context().addCookies([{ name: 'locale', value: 'en', url: 'http://127.0.0.1:4173' }]);
  await page.goto('/login');
  await waitForHydratedPage(page);
  await page.getByLabel(en.auth.loginEmailLabel).fill(actor.email);
  await page.getByLabel(en.auth.loginPasswordLabel, { exact: true }).fill(password);
  await page.getByRole('button', { name: en.auth.loginSubmit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await waitForHydratedPage(page);
}

async function createCommunityViaRpc(
  admin: Actor,
  name: string,
  visibility: 'public' | 'private'
): Promise<string> {
  const created = await admin.client.rpc('create_community', {
    p_name: name,
    p_visibility: visibility,
    p_join_policy: 'instant'
  });
  if (created.error || typeof created.data !== 'string')
    throw created.error ?? new Error('Community fixture failed');
  // These journeys deliberately resolve event instants in the UTC zone; pin the
  // effective admin defaults so a community never inherits a localized default
  // (Europe/Madrid) that would shift every scheduled start.
  await fixtureSql(
    `update public.communities set settings = coalesce(settings,'{}'::jsonb) || ` +
      `'{"timezone":"UTC","admin_defaults":{"timezone":"UTC","currency":"EUR","member_created_leagues_enabled":true}}'::jsonb ` +
      `where id = '${created.data}';`
  );
  return created.data;
}

async function joinCommunityAsActiveMember(
  admin: Actor,
  communityId: string,
  member: Actor
): Promise<void> {
  // Public instant-join communities are joined through the real join RPC (invitation
  // acceptance is private-only per the join-flow RPC contract).
  void admin;
  const joined = await member.client.rpc('join_public_community', { p_community_id: communityId });
  if (joined.error) throw joined.error;
  const membership = await member.client
    .from('community_members')
    .select('status')
    .eq('community_id', communityId)
    .eq('user_id', member.id)
    .is('valid_until', null)
    .maybeSingle();
  if (membership.error || !membership.data)
    throw membership.error ?? new Error('Membership fixture failed');
  if (membership.data.status !== 'active')
    throw new Error(`Membership is ${membership.data.status}, not active`);
}

async function matchNotificationRows(
  actor: Actor,
  kind: string,
  eventId: string
): Promise<{ id: string }[]> {
  const rows = await actor.client
    .from('notifications')
    .select('id')
    .eq('kind', kind)
    .eq('target_id', eventId);
  if (rows.error) throw rows.error;
  return rows.data ?? [];
}

async function publishedEventRow(
  creator: Actor,
  venue: string
): Promise<{
  id: string;
  community_id: string;
  photo_path: string;
  maps_url: string;
  min_level: number | null;
  max_level: number | null;
}> {
  const row = await creator.client
    .from('match_events')
    .select('id,community_id,photo_path,maps_url,min_level,max_level')
    .eq('venue_name', venue)
    .maybeSingle();
  if (row.error || !row.data) throw row.error ?? new Error('Published event row is missing');
  return row.data;
}

/** Trusted local SQL harness (single atomic DO block so concurrent publications never
 * observe disabled triggers): only the future-start creator trigger is bypassed, exactly
 * like the integration fixture suites do for elapsed events. */
function fixtureSql(sql: string): Promise<void> {
  return withDeadlockRetry(() => runFixtureSql(sql));
}

async function runFixtureSql(sql: string): Promise<void> {
  const child = spawnTestSql(serializeMatchFixtureSql(`do $$ begin ${sql} end $$;`));
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  if (code !== 0) throw new Error(`Trusted fixture SQL failed (${code}): ${stdout}\n${stderr}`);
}

// The global Available listing is pruned once per run by e2e/global-setup.ts (integration
// fixture events would otherwise fill the limit-20 page before this suite publishes).

async function detailData(actor: Actor, eventId: string): Promise<Record<string, unknown>> {
  const result = await actor.client.rpc('get_match_event', { p_event_id: eventId });
  if (result.error) throw result.error;
  const data = Array.isArray(result.data) ? result.data[0] : result.data;
  if (typeof data !== 'object' || data === null || Array.isArray(data))
    throw new Error(`Detail for ${eventId} did not resolve to an object`);
  return data;
}

// ---------------------------------------------------------------------------
// Shared wizard helper. The create route currently has no in-app entry link
// (the dashboard only links /matches), so the wizard is reached by its real
// protected URL /matches/create — recorded here, not worked around.
// ---------------------------------------------------------------------------

// Asserts no interactive Ranked/League/booking/payment control. Informational
// status text (the "Ranked"/"Unranked" competition badge) is deliberately allowed.
// The shared Available listing renders every worker's seeded match cards (venue-named links),
// so on the listing the card links are other suites' data, not controls under test: they are
// excluded (`outsideListingCards`) while the shell, tabs and any non-card control stay asserted.

async function openCreateWizard(page: Page): Promise<void> {
  await page.goto('/matches/create');
  await waitForHydratedPage(page);
  await expect(page.getByRole('heading', { name: en.matchCreate.title })).toBeVisible();
}

async function publishMatchViaUi(
  page: Page,
  options: {
    venue: string;
    date?: string;
    startTime?: string;
    visibility?: 'community_open' | 'invite_only';
    teamMode?: 'PREDEFINED_TEAMS' | 'POST_MATCH_TEAMS';
    price?: string;
    maximum?: string;
    inviteeName?: string;
  }
): Promise<void> {
  await openCreateWizard(page);
  const visibility = options.visibility ?? 'community_open';
  await page.getByLabel(en.matchCreate.fields.date).fill(options.date ?? ymd(3));
  await page.getByLabel(en.matchCreate.fields.startTime).fill(options.startTime ?? '19:30');
  await page.getByLabel(en.matchCreate.fields.venueName).fill(options.venue);
  await page
    .getByLabel(en.matchCreate.fields.mapsUrl)
    .fill(`https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(options.venue)}`);
  if (options.price) await page.getByLabel(en.matchCreate.fields.price).fill(options.price);
  await page
    .getByLabel(en.matchCreate.fields.photo)
    .setInputFiles({ name: 'venue.png', mimeType: 'image/png', buffer: matchPhoto() });
  await expect(page.getByRole('button', { name: en.matchCreate.photo.remove })).toBeVisible({
    timeout: 15_000
  });
  await page.getByRole('button', { name: en.matchCreate.next }).click();
  await expect(page.getByText(`· ${en.matchCreate.steps.players}`)).toBeVisible();
  await page
    .getByRole('radio', { name: en.matchCreate.players.registrationOptions[visibility] })
    .click();
  if (options.maximum)
    await page.getByLabel(en.matchCreate.fields.maximumRegistrations).fill(options.maximum);
  if (options.inviteeName) {
    await page.getByLabel(en.matchCreate.invitees.search).fill(options.inviteeName);
    await page.getByRole('button', { name: options.inviteeName }).click();
    await expect(page.getByRole('listitem').filter({ hasText: options.inviteeName })).toBeVisible();
  }
  await page.getByRole('button', { name: en.matchCreate.next }).click();
  await expect(page.getByText(`· ${en.matchCreate.steps.teams}`)).toBeVisible();
  await page
    .getByRole('radio', { name: en.matches.teamMode[options.teamMode ?? 'POST_MATCH_TEAMS'] })
    .check();
  await page.getByRole('button', { name: en.matchCreate.next }).click();
  await expect(page.getByRole('heading', { name: en.matchCreate.readyTitle })).toBeVisible();
  await page.getByRole('button', { name: en.matchCreate.publish }).click();
  await expect(page).toHaveURL(/\/matches$/);
  await waitForHydratedPage(page);
  if (visibility === 'community_open')
    await expect(page.getByRole('link', { name: options.venue, exact: true })).toBeVisible();
}

test.describe.serial('public community_open lifecycle', () => {
  const family: {
    creator?: Actor;
    member?: Actor;
    excluded?: Actor;
    guest?: Actor;
    communityId?: string;
    eventId?: string;
    photoPath?: string;
    venue?: string;
    mapsUrl?: string;
    date?: string;
    startTime?: string;
    contexts?: BrowserContext[];
    creatorPage?: Page;
    memberPage?: Page;
    excludedPage?: Page;
    guestPage?: Page;
  } = {};

  test.beforeAll(async ({ browser }) => {
    family.creator = await createActor('Match Creator');
    family.member = await createActor('Open Member');
    // Level 6.5 sits outside the creator's suggested 2.7–4.7 range.
    family.excluded = await createActor('Range Outsider', 6.5);
    family.guest = await createActor('Public Guest');
    family.communityId = await createCommunityViaRpc(
      family.creator,
      `Open circle ${rand()}`,
      'public'
    );
    await joinCommunityAsActiveMember(family.creator, family.communityId, family.member);
    await joinCommunityAsActiveMember(family.creator, family.communityId, family.excluded);

    family.contexts = [];
    family.creatorPage = await (await newContext(browser)).newPage();
    family.contexts.push(family.creatorPage.context());
    await signIn(family.creatorPage, family.creator);

    family.venue = `Elite Padel Club ${rand()}`;
    family.mapsUrl = 'https://www.google.com/maps/place/?q=place_id:ElitePadel';
    family.date = ymd(3);
    family.startTime = '19:30';
    await publishMatchViaUi(family.creatorPage, {
      venue: family.venue,
      date: family.date,
      startTime: family.startTime,
      teamMode: 'PREDEFINED_TEAMS',
      price: '12',
      maximum: '16'
    });
    const row = await publishedEventRow(family.creator, family.venue);
    family.eventId = row.id;
    family.photoPath = row.photo_path;
    family.mapsUrl = row.maps_url;

    family.memberPage = await (await newContext(browser)).newPage();
    family.excludedPage = await (await newContext(browser)).newPage();
    family.guestPage = await (await newContext(browser)).newPage();
    family.contexts.push(
      family.memberPage.context(),
      family.excludedPage.context(),
      family.guestPage.context()
    );
    await signIn(family.memberPage, family.member);
    await signIn(family.excludedPage, family.excluded);
    await signIn(family.guestPage, family.guest);
  });

  test.afterAll(async () => {
    await Promise.all((family.contexts ?? []).map((context) => context.close()));
  });

  test('publishing accepts the creator first, shows the event and broadcasts exactly once', async () => {
    test.setTimeout(180_000);
    const creator = family.creator!;
    const member = family.member!;
    const eventId = family.eventId!;
    const venue = family.venue!;

    // Creator is the first accepted registration.
    const registrations = await creator.client
      .from('match_event_registrations')
      .select('user_id,accepted_at')
      .eq('match_event_id', eventId);
    expect(registrations.error).toBeNull();
    expect(registrations.data).toHaveLength(1);
    expect(registrations.data![0]!.user_id).toBe(creator.id);

    // The authoritative detail projection reflects the publication inputs.
    const detail = await detailData(creator, eventId);
    expect(detail).toMatchObject({
      event_id: eventId,
      community_id: family.communityId,
      venue_name: venue,
      event_type: 'friendly',
      visibility: 'community_open',
      team_assignment_mode: 'PREDEFINED_TEAMS',
      price_minor: 1200,
      currency: 'EUR',
      timezone: 'UTC',
      restriction_enabled: true,
      min_level: 2.7,
      max_level: 4.7,
      accepted_count: 1,
      playing_count: 0,
      reserve_count: 1,
      more_needed: 3,
      caller_badge: 'creator'
    });

    // Creator detail page: acceptance, cost, timezone, maps and the real image.
    const creatorPage = family.creatorPage!;
    await creatorPage.goto(`/matches/${eventId}`);
    await waitForHydratedPage(creatorPage);
    await expect(
      creatorPage.getByRole('heading', { level: 1, name: en.matches.detail.barTitle, exact: true })
    ).toBeVisible();
    await expect(
      creatorPage
        .getByRole('region', { name: venue, exact: true })
        .getByText(en.matches.detail.visibility.community_open, { exact: true })
    ).toBeVisible();
    await expect(creatorPage.getByText(en.matches.detail.creatorAccepted)).toBeVisible();
    await expect(creatorPage.getByText('€12.00', { exact: true })).toBeVisible();
    await expect(creatorPage.getByText('Timezone: UTC')).toBeVisible();
    const mapsLink = creatorPage.getByRole('link', {
      name: en.matches.detail.viewCourtLocationFor.replace('{{venue}}', venue)
    });
    await expect(mapsLink).toHaveAttribute('href', family.mapsUrl!);
    const photo = creatorPage.getByRole('img', { name: en.matches.card.photoAlt });
    await expect(photo).toBeVisible();
    await expect
      .poll(() =>
        photo.evaluate((node) => (node instanceof HTMLImageElement ? node.naturalWidth : 0))
      )
      .toBeGreaterThan(0);

    // Exactly one publication notification for the other active member.
    expect(await matchNotificationRows(member, 'match_event_published', eventId)).toHaveLength(1);
    const memberPage = family.memberPage!;
    await memberPage.goto('/notifications');
    await waitForHydratedPage(memberPage);
    const cards = memberPage
      .locator('main li')
      .filter({ hasText: en.notifications.kinds.match_event_published });
    await expect(cards).toHaveCount(1);
    await expect(cards.getByText(venue)).toBeVisible();
    await cards.getByRole('link', { name: en.notifications.kinds.match_event_published }).click();
    await expect(memberPage).toHaveURL(new RegExp(`/matches/${eventId}$`));
    await expect(
      memberPage.getByRole('heading', { level: 1, name: en.matches.detail.barTitle, exact: true })
    ).toBeVisible();
    await expect(
      memberPage
        .getByRole('region', { name: venue, exact: true })
        .getByText(en.matches.detail.visibility.community_open, { exact: true })
    ).toBeVisible();

    // The member discovers the event in Available.
    await memberPage.goto('/matches');
    await waitForHydratedPage(memberPage);
    await expect(memberPage.getByRole('link', { name: venue, exact: true })).toBeVisible();

    // A filter runs in the database, and a reload keeps it.
    const chip = (name: string) => memberPage.getByRole('checkbox', { name, exact: true });
    await chip(en.matches.type.competitive).click();
    // The card goes; an empty result may still suggest the match in a row.
    await expect(memberPage.getByRole('article').filter({ hasText: venue })).toHaveCount(0);
    await chip(en.matches.type.friendly).click();
    await expect(chip(en.matches.type.competitive)).not.toBeChecked();
    await memberPage.reload();
    await waitForHydratedPage(memberPage);
    await expect(chip(en.matches.type.friendly)).toBeChecked();
    await expect(memberPage.getByRole('link', { name: venue, exact: true })).toBeVisible();
  });

  test('an authenticated nonmember discovers the public event and image but receives no broadcast', async () => {
    const guest = family.guest!;
    const guestPage = family.guestPage!;
    const eventId = family.eventId!;
    const venue = family.venue!;

    expect(await matchNotificationRows(guest, 'match_event_published', eventId)).toEqual([]);
    await guestPage.goto('/matches');
    await waitForHydratedPage(guestPage);
    const card = guestPage.getByRole('link', { name: venue, exact: true });
    await expect(card).toBeVisible();
    await card.click();
    await expect(guestPage).toHaveURL(new RegExp(`/matches/${eventId}$`));
    await expect(
      guestPage.getByRole('heading', { level: 1, name: en.matches.detail.barTitle, exact: true })
    ).toBeVisible();
    await expect(
      guestPage
        .getByRole('region', { name: venue, exact: true })
        .getByText(en.matches.detail.visibility.community_open, { exact: true })
    ).toBeVisible();
    const photo = guestPage.getByRole('img', { name: en.matches.card.photoAlt });
    await expect(photo).toBeVisible();
    await expect
      .poll(() =>
        photo.evaluate((node) => (node instanceof HTMLImageElement ? node.naturalWidth : 0))
      )
      .toBeGreaterThan(0);
    const mapsLink = guestPage.getByRole('link', {
      name: en.matches.detail.viewCourtLocationFor.replace('{{venue}}', venue)
    });
    await expect(mapsLink).toHaveAttribute('href', family.mapsUrl!);
    await expect(mapsLink).toHaveAttribute('rel', /noopener noreferrer/);
    expect(await matchNotificationRows(guest, 'match_event_published', eventId)).toEqual([]);
  });
});

test('invite_only stays invisible until an explicit invitation and never auto-registers', async ({
  browser
}) => {
  test.setTimeout(300_000);
  const host = await createActor('Invite Host');
  const member = await createActor('Plain Member');
  const invitee = await createActor('Invited Guest');
  const stranger = await createActor('Invite Stranger');
  const communityId = await createCommunityViaRpc(host, `Invite circle ${rand()}`, 'public');
  await joinCommunityAsActiveMember(host, communityId, member);
  await joinCommunityAsActiveMember(host, communityId, invitee);

  const hostContext = await newContext(browser);
  const memberContext = await newContext(browser);
  const strangerContext = await newContext(browser);
  const inviteeContext = await newContext(browser);
  try {
    const hostPage = await hostContext.newPage();
    await signIn(hostPage, host);
    const venue = `Invitation Court ${rand()}`;
    await publishMatchViaUi(hostPage, {
      venue,
      visibility: 'invite_only',
      inviteeName: invitee.displayName
    });
    const row = await publishedEventRow(host, venue);
    const eventId = row.id;

    // No broadcast anywhere; exactly one invitation for the invitee.
    expect(await matchNotificationRows(invitee, 'match_event_invitation', eventId)).toHaveLength(1);
    expect(await matchNotificationRows(invitee, 'match_event_published', eventId)).toEqual([]);
    expect(await matchNotificationRows(member, 'match_event_published', eventId)).toEqual([]);
    expect(await matchNotificationRows(member, 'match_event_invitation', eventId)).toEqual([]);
    expect(await matchNotificationRows(stranger, 'match_event_published', eventId)).toEqual([]);
    expect(await matchNotificationRows(host, 'match_event_published', eventId)).toEqual([]);

    const memberPage = await memberContext.newPage();
    const strangerPage = await strangerContext.newPage();
    await signIn(memberPage, member);
    await signIn(strangerPage, stranger);

    // Ordinary member and stranger: invisible in the list, direct DB access and deep link.
    for (const [page, actor] of [
      [memberPage, member],
      [strangerPage, stranger]
    ] as const) {
      await page.goto('/matches');
      await waitForHydratedPage(page);
      await expect(page.getByRole('link', { name: venue, exact: true })).toHaveCount(0);
      const denied = await actor.client.rpc('get_match_event', { p_event_id: eventId });
      expect(denied.data ?? null).toBeNull();
      await page.goto(`/matches/${eventId}`);
      await waitForHydratedPage(page);
      await expect(page.getByText(en.matches.unavailable)).toBeVisible();
    }

    // The invited member: INVITED badge, invitation context and notification — no registration.
    const registrationsBefore = await host.client
      .from('match_event_registrations')
      .select('user_id')
      .eq('match_event_id', eventId);
    expect(registrationsBefore.error).toBeNull();
    expect(registrationsBefore.data).toEqual([{ user_id: host.id }]);

    const inviteePage = await inviteeContext.newPage();
    await signIn(inviteePage, invitee);
    await inviteePage.goto('/matches/my');
    await waitForHydratedPage(inviteePage);
    const card = inviteePage.locator('main article').filter({ hasText: venue });
    await expect(card).toHaveCount(1);
    await expect(
      card.getByText(en.matches.pills.invitedBy.replace('{{name}}', host.displayName), {
        exact: true
      })
    ).toBeVisible();
    await inviteePage.goto(`/matches/${eventId}`);
    await waitForHydratedPage(inviteePage);
    await expect(
      inviteePage.getByRole('heading', { level: 1, name: en.matches.detail.barTitle, exact: true })
    ).toBeVisible();
    await expect(
      inviteePage
        .getByRole('region', { name: venue, exact: true })
        .getByText(en.matches.detail.visibility.invite_only, { exact: true })
    ).toBeVisible();
    await expect(inviteePage.getByText(en.matches.detail.invitationInfo)).toBeVisible();

    const invitationRows = await matchNotificationRows(invitee, 'match_event_invitation', eventId);
    await inviteePage.goto('/notifications');
    await waitForHydratedPage(inviteePage);
    const invitationCard = inviteePage
      .locator('main li')
      .filter({ hasText: en.notifications.kinds.match_event_invitation });
    await expect(invitationCard).toHaveCount(1);
    await expect(invitationCard.getByText(venue)).toBeVisible();
    await inviteePage.goto(`/notifications/${invitationRows[0]!.id}`);
    await waitForHydratedPage(inviteePage);
    await expect(
      inviteePage.getByRole('heading', {
        level: 1,
        name: en.notifications.kinds.match_event_invitation
      })
    ).toBeVisible();
    await expect(
      inviteePage.getByText(en.notifications.match.invitedBy.replace('{{name}}', host.displayName))
    ).toBeVisible();
    // Detail rows render as a label/value pair (notification-detail frames), not "Venue: value".
    await expect(
      inviteePage.locator('main').getByText(en.notifications.match.venue, { exact: true })
    ).toBeVisible();
    await expect(inviteePage.locator('main').getByText(venue, { exact: true })).toBeVisible();

    const registrationsAfter = await host.client
      .from('match_event_registrations')
      .select('user_id')
      .eq('match_event_id', eventId);
    expect(registrationsAfter.data).toEqual([{ user_id: host.id }]);

    // Accepting from the list says what really happened: with two players, a reserve place.
    await inviteePage.goto('/matches/my');
    await waitForHydratedPage(inviteePage);
    await inviteePage
      .getByRole('button', { name: en.matches.reply.acceptName.replace('{{venue}}', venue) })
      .click();
    await expect(
      inviteePage.getByText(en.matches.reply.reservePlace.replace('{{position}}', '2'), {
        exact: true
      })
    ).toBeVisible();
    await expect(card.getByText(en.matches.detail.reserveNotice)).toBeVisible();
    // The reply section is gone, so the page title takes the focus.
    await expect(inviteePage.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(inviteePage.getByRole('region', { name: en.matches.reply.title })).toHaveCount(0);
  } finally {
    await Promise.all([
      hostContext.close(),
      memberContext.close(),
      strangerContext.close(),
      inviteeContext.close()
    ]);
  }
});
