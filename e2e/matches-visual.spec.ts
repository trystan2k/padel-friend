import { serializeMatchFixtureSql, withDeadlockRetry } from './match-fixture-sql';
import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page
} from '@playwright/test';
import { spawnTestSql, testSupabaseConfig } from './test-supabase-config';
import { waitForHydratedPage } from './auth-helpers';

// Visual smoke: create wizard Details (wHaAb) and the populated Available list (ENn8Q), mobile 390x844,
// English, light. Baselines are Chromium captures of en/light; times and day rows are masked because
// fixture instants move with the clock.

type Copy = {
  auth: { loginEmailLabel: string; loginPasswordLabel: string; loginSubmit: string };
  matches: {
    title: string;
    navigationLabel: string;
    back: string;
    tabs: { available: string; my: string; past: string };
    visibility: { community_open: string; invite_only: string };
    type: { competitive: string; friendly: string };
    teamMode: { PREDEFINED_TEAMS: string; POST_MATCH_TEAMS: string };
    unavailable: string;
    offline: string;
    loading: string;
    error: string;
    retry: string;
    loadMore: string;
    empty: { available: string; past: string };
    emptyHint: { available: string; my: string; past: string };
    badges: { invited: string; reserve: string };
    invitations: { accept: string; decline: string };
    counts: Record<string, string>;
    card: { pricePerPlayer: string };
    detail: {
      title: string;
      barTitle: string;
      visibility: { community_open: string; invite_only: string };
      participants: string;
      participation: string;
      accepted: string;
      creatorAccepted: string;
      invitationInfo: string;
      pastScheduled: string;
      outcomeUnavailable: string;
      guestApprovalRequired: string;
      share: string;
      shareUrl: string;
      viewCourtLocationFor: string;
    };
  };
  // PAF-5 added the real registration surface to the detail screens; the guest
  // view now carries the genuine request CTA (see the guest test).
  matchRegistration: { join: { button: string }; requests: { listOpen: string } };
  matchCreate: {
    title: string;
    next: string;
    previous: string;
    cancel: string;
    stepOf: string;
    readyTitle: string;
    reviewRows: { when: string; where: string; level: string; teams: string; yes: string };
    review: string;
    publish: string;
    informationalOnly: string;
    steps: { details: string; players: string; teams: string; review: string };
    fields: {
      community: string;
      date: string;
      startTime: string;
      timezone: string;
      type: string;
      visibility: string;
      savedVenue: string;
      venueName: string;
      mapsUrl: string;
      photo: string;
      price: string;
      currency: string;
      paymentNote: string;
      maximumRegistrations: string;
      cutoff: string;
      courtNotes: string;
      duration: string;
      notes: string;
      minLevel: string;
      maxLevel: string;
      courtBooked: string;
    };
    helpers: { defaultCutoff: string; suggestedDays: string };
    players: {
      format: string;
      formatGroups_one: string;
      formatGroups_other: string;
      registration: string;
      registrationOptions: { community_open: string; invite_only: string };
      levelRange: string;
      anyLevel: string;
      customRange: string;
    };
    invitees: { search: string; selected: string };
    photo: { remove: string; unavailable: string };
  };
};

const localeCopy = (locale: string): Copy =>
  JSON.parse(
    readFileSync(new URL(`../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
  );
const en = localeCopy('en');

const password = 'Password123!';
const config = localConfig();

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
  locale: 'en-US',
  serviceWorkers: 'block'
});

type Actor = { id: string; email: string; displayName: string; client: SupabaseClient };

function localConfig() {
  return testSupabaseConfig();
}

/** A real, decodable 1x1 PNG (70 bytes) — valid magic bytes and a real browser image. */
function matchPhoto(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
}

/** UTC calendar date offset by whole days; fixture instants resolve in the community UTC zone. */
function ymd(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

async function createActor(displayName: string, level = 3.2): Promise<Actor> {
  const bootstrap = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const email = `match-visual-${crypto.randomUUID()}@test.local`;
  const signup = await bootstrap.auth.signUp({ email, password });
  if (signup.error || !signup.data.session || !signup.data.user)
    throw new Error(
      `Could not create local visual E2E actor: ${signup.error?.message ?? 'no session'}`
    );
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const session = await client.auth.setSession(signup.data.session);
  if (session.error) throw session.error;
  const onboarded = await client.rpc('onboard_player', {
    p_display_name: displayName,
    p_preferred_side: 'EITHER',
    p_initial_level: level
  });
  if (onboarded.error) throw onboarded.error;
  return { id: signup.data.user.id, email, displayName, client };
}

async function createPublicCommunity(admin: Actor): Promise<string> {
  const created = await admin.client.rpc('create_community', {
    p_name: 'Vale Padel Society',
    p_visibility: 'public',
    p_join_policy: 'instant'
  });
  if (created.error || typeof created.data !== 'string')
    throw created.error ?? new Error('Community fixture failed');
  await pinCommunityUtc(created.data);
  return created.data;
}

/** The frames under visual QA resolve every event instant in the UTC zone; pin the
 * effective admin defaults so the community never inherits a localized default
 * (Europe/Madrid) that would shift every scheduled start. */
async function pinCommunityUtc(communityId: string): Promise<void> {
  await fixtureSql(
    `update public.communities set settings = coalesce(settings,'{}'::jsonb) || ` +
      `'{"timezone":"UTC","admin_defaults":{"timezone":"UTC","currency":"EUR","member_created_leagues_enabled":true}}'::jsonb ` +
      `where id = '${communityId}';`
  );
}

async function joinAsActiveMember(communityId: string, member: Actor): Promise<void> {
  const joined = await member.client.rpc('join_public_community', { p_community_id: communityId });
  if (joined.error) throw joined.error;
}

async function stagePhoto(actor: Actor, communityId: string, eventId: string): Promise<string> {
  const path = `${communityId}/${eventId}/${actor.id}/${crypto.randomUUID()}.png`;
  const upload = await actor.client.storage
    .from('match-event-photos')
    .upload(path, matchPhoto(), { contentType: 'image/png' });
  if (upload.error) throw upload.error;
  return path;
}

function publishInput(
  communityId: string,
  draft: {
    date: string;
    startTime: string;
    eventType: 'competitive' | 'friendly';
    visibility: 'community_open' | 'invite_only';
    teamMode: 'PREDEFINED_TEAMS' | 'POST_MATCH_TEAMS';
    venueName: string;
    mapsUrl: string;
    photoPath: string;
    price?: string;
    maximum?: number;
  }
): Record<string, unknown> {
  return {
    community_id: communityId,
    date: draft.date,
    start_time: draft.startTime,
    event_type: draft.eventType,
    visibility: draft.visibility,
    team_assignment_mode: draft.teamMode,
    venue_name: draft.venueName,
    maps_url: draft.mapsUrl,
    photo_path: draft.photoPath,
    saved_venue_id: null,
    court_notes: null,
    duration_minutes: null,
    notes: null,
    court_booked: false,
    restriction_enabled: true,
    min_level: 2.7,
    max_level: 4.7,
    price: draft.price ?? null,
    currency: draft.price ? 'EUR' : null,
    payment_note: null,
    maximum_registrations: draft.maximum ?? null,
    cutoff_at: null
  };
}

async function publishFixture(
  actor: Actor,
  eventId: string,
  input: Record<string, unknown>,
  inviteeIds: string[] = []
): Promise<void> {
  const result = await actor.client.rpc('publish_match_event', {
    p_event_id: eventId,
    p_input: input,
    p_invitee_ids: inviteeIds
  });
  if (result.error || result.data !== eventId)
    throw result.error ?? new Error(`Publication fixture failed for ${eventId}`);
}

/** Trusted local SQL harness (single atomic DO block; only immutability/future-start
 * triggers are bypassed, exactly like the functional and integration fixture suites). */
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

// ---------------------------------------------------------------------------
// Browser helpers
// ---------------------------------------------------------------------------

type Viewport = { width: number; height: number };

async function newContext(
  browser: Browser,
  options: { viewport?: Viewport; locale?: string; theme?: 'light' | 'dark' } = {}
): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: options.viewport ?? { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    locale: 'en-US',
    serviceWorkers: 'block'
  });
  await context.addCookies([
    { name: 'locale', value: options.locale ?? 'en', url: 'http://127.0.0.1:4173' },
    { name: 'theme', value: options.theme ?? 'light', url: 'http://127.0.0.1:4173' }
  ]);
  return context;
}

async function signIn(page: Page, actor: Actor, copy: Copy = en): Promise<void> {
  await page.goto('/login');
  await waitForHydratedPage(page);
  await page.getByLabel(copy.auth.loginEmailLabel).fill(actor.email);
  await page.getByLabel(copy.auth.loginPasswordLabel, { exact: true }).fill(password);
  await page.getByRole('button', { name: copy.auth.loginSubmit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await waitForHydratedPage(page);
}

async function ready(page: Page): Promise<void> {
  await waitForHydratedPage(page);
  await page.evaluate(async () => {
    // Text-driven font loading is lazy: force the exact faces the app renders with so
    // screenshots never race a pending webfont.
    await Promise.all(
      ['400', '500', '600', '700', '800'].map((weight) =>
        document.fonts.load(`${weight} 16px Figtree`)
      )
    );
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images, async (image) => {
        if (!image.complete) await image.decode().catch(() => undefined);
      })
    );
  });
  const fonts = await page.evaluate(() => ({
    figtree: ['400', '600', '700', '800'].every((weight) =>
      document.fonts.check(`${weight} 16px Figtree`)
    )
  }));
  expect(fonts, 'Figtree must be available before screenshot').toEqual({ figtree: true });
}

async function publishCompetitiveFixture(
  host: Actor,
  communityId: string,
  eventId: string
): Promise<void> {
  await publishFixture(
    host,
    eventId,
    publishInput(communityId, {
      date: ymd(2),
      startTime: '10:00',
      eventType: 'competitive',
      visibility: 'community_open',
      teamMode: 'POST_MATCH_TEAMS',
      venueName: VENUES.competitive,
      mapsUrl: 'https://maps.google.com/maps/place/padelclub',
      photoPath: await stagePhoto(host, communityId, eventId),
      price: '7.5'
    })
  );
}

async function publishReserveFixture(
  host: Actor,
  communityId: string,
  eventId: string
): Promise<void> {
  await publishFixture(
    host,
    eventId,
    publishInput(communityId, {
      date: ymd(2),
      startTime: '15:00',
      eventType: 'friendly',
      visibility: 'community_open',
      teamMode: 'POST_MATCH_TEAMS',
      venueName: VENUES.reserve,
      mapsUrl: 'https://maps.google.com/maps/place/arena-duarte',
      photoPath: await stagePhoto(host, communityId, eventId)
    })
  );
}

async function ensureReserveRegistration(member: Actor, reserveId: string): Promise<void> {
  // Second accepted registration (trusted fixture insert): the host keeps FIFO #1, the
  // member lands in the reserve segment (2 accepted → 0 playing / 2 reserve) and must
  // see the personal RESERVE badge. The anchors CHECK requires the accepted row to
  // carry order/status/source, and the event's next accepted ordinal must advance
  // past the fixture's order so PAF-5.2 allocations cannot collide with it.
  const existing = await member.client
    .from('match_event_registrations')
    .select('user_id')
    .eq('match_event_id', reserveId)
    .eq('user_id', member.id)
    .maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return;
  await fixtureSql(
    `insert into public.match_event_registrations(match_event_id,user_id,accepted_at,accepted_order,participation_status,registration_source) ` +
      `values ('${reserveId}','${member.id}', now() + interval '2 seconds', 2, 'reserve', 'member'); ` +
      `insert into public.match_event_registration_attempts ` +
      `(registration_id,match_event_id,user_id,outcome,registration_source,requested_at,decided_at,accepted_at,accepted_order,required_generation,confirmed_generation) ` +
      `select id,match_event_id,user_id,lifecycle,registration_source,accepted_at,accepted_at,accepted_at,accepted_order,0,0 ` +
      `from public.match_event_registrations where match_event_id='${reserveId}' and current_attempt_id is null; ` +
      `update public.match_event_registrations r set current_attempt_id=a.id from public.match_event_registration_attempts a ` +
      `where a.registration_id=r.id and r.match_event_id='${reserveId}' and r.current_attempt_id is null; ` +
      `update public.match_event_registration_state set next_accepted_ordinal = 3 where match_event_id = '${reserveId}';`
  );
}

async function publishFriendlyFixture(
  host: Actor,
  communityId: string,
  eventId: string
): Promise<void> {
  await publishFixture(
    host,
    eventId,
    publishInput(communityId, {
      date: ymd(3),
      // Early start: other specs publish public events on this day that must not sort ahead of it.
      startTime: '08:00',
      eventType: 'friendly',
      visibility: 'community_open',
      teamMode: 'PREDEFINED_TEAMS',
      venueName: VENUES.friendly,
      mapsUrl: 'https://maps.google.com/maps/place/corte-luminosa',
      photoPath: await stagePhoto(host, communityId, eventId),
      price: '12',
      maximum: 16
    })
  );
}

async function publishInvitedFixture(
  host: Actor,
  communityId: string,
  eventId: string,
  invitee: Actor
): Promise<void> {
  await publishFixture(
    host,
    eventId,
    publishInput(communityId, {
      date: ymd(4),
      startTime: '11:00',
      eventType: 'competitive',
      visibility: 'invite_only',
      teamMode: 'PREDEFINED_TEAMS',
      venueName: VENUES.invited,
      mapsUrl: 'https://maps.google.com/maps/place/society-privada',
      photoPath: await stagePhoto(host, communityId, eventId),
      price: '9.9'
    }),
    [invitee.id]
  );
}

const VENUES = {
  competitive: 'Padelclubgemeinschaftszentrum',
  reserve: 'Arena Duarte',
  friendly: 'Corte Luminosa',
  invited: 'Society Privada'
};

/** Fixture instants move with the clock, so times and day rows are masked in baselines. */
function dynamicMask(page: Page): Locator[] {
  return [
    // Times covered by the opaque bottom bar are tagged below and not masked: the mask rectangle
    // would otherwise paint into the bar band.
    page.locator('main time:not([data-behind-nav])'),
    page.locator('main section[aria-labelledby^="matches-day-"] > div:first-child')
  ];
}

/** Organizer, one player and three requesters: Mariana (member), Rafa (above range), Beatriz (guest). */
async function seedPlaceRequests(): Promise<{ host: Actor; eventId: string }> {
  const host = await createActor('Thiago Reis', 3.8);
  const player = await createActor('Ana Martins', 3.7);
  const mariana = await createActor('Mariana Costa', 3.6);
  const rafa = await createActor('Rafa Gómez', 4.1);
  const guest = await createActor('Beatriz Romero', 3.5);
  const communityId = await createPublicCommunity(host);
  for (const member of [player, mariana, rafa]) await joinAsActiveMember(communityId, member);
  const eventId = crypto.randomUUID();
  await publishFixture(host, eventId, {
    ...publishInput(communityId, {
      date: ymd(5),
      startTime: '09:00',
      eventType: 'competitive',
      visibility: 'community_open',
      teamMode: 'POST_MATCH_TEAMS',
      venueName: 'Padel Arena Central',
      mapsUrl: 'https://maps.google.com/maps/place/arena-central',
      photoPath: await stagePhoto(host, communityId, eventId),
      maximum: 6
    }),
    min_level: 3,
    max_level: 4
  });
  const submit = async (actor: Actor) => {
    const sent = await actor.client.rpc('submit_match_registration', { p_match_event_id: eventId });
    if (sent.error) throw sent.error;
  };
  const range = (min: number, max: number) =>
    fixtureSql(
      'alter table public.match_events disable trigger match_event_immutable; ' +
        `update public.match_events set min_level = ${min}, max_level = ${max} where id = '${eventId}'; ` +
        'alter table public.match_events enable trigger match_event_immutable;'
    );
  await submit(player);
  // A member inside the range joins at once: Mariana asks while the range leaves them out.
  await range(5, 7);
  await submit(mariana);
  await range(3, 4);
  await submit(rafa);
  await submit(guest);
  return { host, eventId };
}

test('Place requests matches the approved frame CLn9x', async ({ browser }) => {
  test.setTimeout(360_000);
  const { host, eventId } = await seedPlaceRequests();
  // The match's zone, so the hero adds no zone name on any machine.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'block'
  });
  await context.addCookies([{ name: 'locale', value: 'en', url: 'http://127.0.0.1:4173' }]);
  const page = await context.newPage();
  try {
    await signIn(page, host);
    await page.clock.setFixedTime(new Date());
    await page.goto(`/matches/${eventId}/requests`);
    await ready(page);
    await expect(
      page.getByRole('list', { name: en.matchRegistration.requests.listOpen })
    ).toBeVisible();
    // Dates and request ages follow the server's clock: they are pinned as text.
    await page.getByText(/^Registration closes/).evaluate((details) => {
      details.textContent = 'Registration closes Sat, 8:00 AM';
      const date = details.parentElement?.querySelector('p');
      if (date) date.textContent = 'Sat, Jan 3, 9:00 AM';
    });
    await page.getByText(/asked /i).evaluateAll((notes) => {
      for (const note of notes)
        note.textContent = note.textContent.replace(/(asked ).*$/i, '$16 min. ago');
    });
    await expect(page).toHaveScreenshot('CLn9x-light.png', {
      animations: 'disabled',
      caret: 'hide',
      clip: { x: 0, y: 0, width: 390, height: 844 },
      maxDiffPixelRatio: 0.01
    });
  } finally {
    await context.close();
  }
});

test('create wizard — Details matches the approved frame wHaAb', async ({ browser }) => {
  test.setTimeout(300_000);
  const host = await createActor('Marina Alves');
  await createPublicCommunity(host);
  const context = await newContext(browser);
  const page = await context.newPage();
  try {
    await signIn(page, host);
    // The suggested-day chips are labelled from today's date; wide labels (`Sat, Dec 19`) wrap to
    // a second row. Pin the client clock to a date with short weekend labels so the geometry
    // does not depend on when the suite runs, and mask the chips (they follow the date).
    await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
    await page.goto('/matches/create');
    await ready(page);
    await expect(page.getByRole('heading', { level: 1, name: en.matchCreate.title })).toBeVisible();
    const suggestedDays = page.getByRole('radiogroup', {
      name: en.matchCreate.helpers.suggestedDays
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('wHaAb-light.png', {
      animations: 'disabled',
      caret: 'hide',
      clip: { x: 0, y: 0, width: 390, height: 844 },
      maxDiffPixelRatio: 0.01,
      mask: [suggestedDays]
    });
  } finally {
    await context.close();
  }
});

test('Available — populated listing stays inside the approved visual envelope', async ({
  browser
}) => {
  test.setTimeout(360_000);
  const host = await createActor('Marina Alves');
  const member = await createActor('Rafael Nunes');
  const invitee = await createActor('Beatriz Costa');
  const communityId = await createPublicCommunity(host);
  await joinAsActiveMember(communityId, member);
  await joinAsActiveMember(communityId, invitee);
  // The earliest events own the above-the-fold region of Available, in starts_at order.
  const competitiveId = crypto.randomUUID();
  await publishCompetitiveFixture(host, communityId, competitiveId);
  const reserveId = crypto.randomUUID();
  await publishReserveFixture(host, communityId, reserveId);
  await ensureReserveRegistration(member, reserveId);
  await publishFriendlyFixture(host, communityId, crypto.randomUUID());
  await publishInvitedFixture(host, communityId, crypto.randomUUID(), invitee);

  const context = await newContext(browser);
  const page = await context.newPage();
  try {
    await signIn(page, member);
    // Pinned like the wizard capture: nothing the client draws from its own clock may move.
    await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
    await page.goto('/matches');
    await ready(page);
    await expect(page.getByRole('heading', { level: 1, name: en.matches.title })).toBeVisible();
    const cards = page.locator('main article');
    await expect(cards.filter({ hasText: VENUES.competitive })).toHaveCount(1);
    await expect(cards.filter({ hasText: VENUES.reserve })).toHaveCount(1);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      const navTop =
        document.querySelector('nav[data-app-nav]')?.getBoundingClientRect().top ?? Infinity;
      for (const time of document.querySelectorAll('main time')) {
        const behind = time.getBoundingClientRect().bottom > navTop;
        time.toggleAttribute('data-behind-nav', behind);
        if (behind) time.textContent = '00:00 AM';
      }
    });
    // Fixture instants move with the clock, so the masked <time> box width (and the zone label beside
    // it) varied with the hour of the run. Pin the text after the structural checks ran.
    await page.locator('main time').evaluateAll((times) => {
      for (const time of times) time.textContent = '00:00 AM';
    });
    // Below the two day-2 fixtures the list holds whatever other specs published, so it differs
    // with the specs that ran before. Keep it out of the capture.
    await page.evaluate((venue) => {
      const last = [...document.querySelectorAll('main article')].find((card) =>
        card.textContent?.includes(venue)
      );
      for (
        let node: Element | null | undefined = last;
        node && node.tagName !== 'MAIN';
        node = node.parentElement
      ) {
        for (let next = node.nextElementSibling; next; next = next.nextElementSibling) {
          next.setAttribute('style', 'visibility: hidden');
        }
      }
    }, VENUES.reserve);
    await expect(page).toHaveScreenshot('ENn8Q-light.png', {
      animations: 'disabled',
      caret: 'hide',
      clip: { x: 0, y: 0, width: 390, height: 844 },
      maxDiffPixelRatio: 0.01,
      mask: dynamicMask(page)
    });
  } finally {
    await context.close();
  }
});

test('match detail — a member about to join stays inside the approved visual envelope', async ({
  browser
}) => {
  test.setTimeout(360_000);
  const host = await createActor('Marina Alves');
  const first = await createActor('Rafael Nunes');
  const viewer = await createActor('Beatriz Costa');
  const communityId = await createPublicCommunity(host);
  await joinAsActiveMember(communityId, first);
  await joinAsActiveMember(communityId, viewer);
  const eventId = crypto.randomUUID();
  await publishFixture(
    host,
    eventId,
    publishInput(communityId, {
      date: ymd(2),
      startTime: '10:00',
      eventType: 'competitive',
      visibility: 'community_open',
      teamMode: 'POST_MATCH_TEAMS',
      venueName: 'Padel Indoor Norte',
      mapsUrl: 'https://maps.google.com/maps/place/padelnorte',
      photoPath: await stagePhoto(host, communityId, eventId),
      price: '7.5'
    })
  );
  const joined = await first.client.rpc('submit_match_registration', { p_match_event_id: eventId });
  if (joined.error) throw joined.error;

  // The match's zone, so the hero adds no zone name on any machine.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'block'
  });
  await context.addCookies([{ name: 'locale', value: 'en', url: 'http://127.0.0.1:4173' }]);
  const page = await context.newPage();
  try {
    await signIn(page, viewer);
    await page.goto(`/matches/${eventId}`);
    await ready(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Padel Indoor Norte' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: en.matchRegistration.join.button })
    ).toBeVisible();
    // The match day follows the clock: the hero's date and the closing fact are pinned as text.
    await page.locator('main h1').evaluate((heading) => {
      const date = heading.previousElementSibling?.querySelector('p');
      if (date) date.textContent = 'Sat, Jan 3';
    });
    await page
      .locator('main dl > div:last-child > dd')
      .evaluate((value) => (value.textContent = 'Sat 10:00'));
    await expect(page).toHaveScreenshot('fo8Zn-light.png', {
      animations: 'disabled',
      caret: 'hide',
      clip: { x: 0, y: 0, width: 390, height: 844 },
      maxDiffPixelRatio: 0.01
    });
  } finally {
    await context.close();
  }
});
