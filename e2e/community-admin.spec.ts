import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { testSupabaseConfig } from './test-supabase-config';
import { trustedClient } from '../test/helpers/trusted-client';
import { waitForHydratedPage } from './auth-helpers';

type Copy = {
  communitySurface: { joinRequests_one: string; place: { title: string } };
  language: string;
  theme: string;
  appShell: { navigation: string; nav: { community: string } };
  auth: { loginEmailLabel: string; loginPasswordLabel: string; loginSubmit: string };
  onboarding: {
    name: string;
    side: string;
    sideEitherShort: string;
    save: string;
  };
  communityAdmin: {
    backToDashboard: string;
    title: Record<string, string>;
    navigation: string;
    nav: Record<string, string>;
    accessDeniedTitle: string;
    action: Record<string, string>;
    status: Record<string, string>;
    confirmAction: string;
    sheetClose: string;
    search: string;
    searchLabel: string;
    loadMore: string;
    levelReadOnly: string;
    settingsAdminNote: string;
    settings: {
      name: string;
      city: string;
      description: string;
      details: string;
      timezone: string;
      memberCreatedLeagues: string;
      visibility: string;
      joinPolicy: string;
    };
    requestMessage: { action: string };
    save: string;
    venue: {
      add: string;
      name: string;
      address: string;
      mapsUrl: string;
      archive: string;
      edit: string;
      openMap: string;
      historyNote: string;
    };
    audit: { openMember: string; recentChanges: string };
    accessDenied: string;
  };
};

const en: Copy = JSON.parse(
  readFileSync(new URL('../src/locales/en/translation.json', import.meta.url), 'utf8')
);
const pt: Copy = JSON.parse(
  readFileSync(new URL('../src/locales/pt-BR/translation.json', import.meta.url), 'utf8')
);
const es: Copy = JSON.parse(
  readFileSync(new URL('../src/locales/es/translation.json', import.meta.url), 'utf8')
);
// Clubhouse admin geometry at the 390×844 viewport: 20px page inset (350px content), 52px controls.
const pageInset = 20;
const contentWidth = 350;
const controlHeight = 52;

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
  serviceWorkers: 'block'
});

function localConfig() {
  return testSupabaseConfig();
}
const config = localConfig();
const password = 'Password123!';
type Actor = { email: string; client: SupabaseClient; id: string };

async function createActor(label: string): Promise<Actor> {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const email = `admin-ui-${slug}-${crypto.randomUUID()}@test.local`;
  const anon = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const created = await anon.auth.signUp({ email, password });
  if (created.error || !created.data.session || !created.data.user)
    throw new Error(
      `Could not create real-Supabase E2E user (${created.error?.message ?? 'session unavailable'})`
    );
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const sessionResult = await client.auth.setSession(created.data.session);
  if (sessionResult.error) throw sessionResult.error;
  const profile = await retryFixtureDeadlock(() =>
    client.rpc('onboard_player', {
      p_display_name: label,
      p_preferred_side: 'EITHER',
      p_initial_level: 3.2
    })
  );
  if (profile.error) throw profile.error;
  return { email, client, id: created.data.user.id };
}

const DEADLOCK_SQLSTATE = '40P01';
const DEADLOCK_ATTEMPTS = 4;

/**
 * Fixture writes go through PostgREST while another worker's fixture cleanup toggles triggers
 * (strong table locks in a different order), so Postgres can pick the fixture write as a deadlock
 * victim. A victim is rolled back completely, so replaying the same write is safe; only SQLSTATE
 * 40P01 is retried (bounded) and every other error surfaces on the first attempt.
 */
async function retryFixtureDeadlock<T extends { error: { code?: string } | null }>(
  run: () => PromiseLike<T>
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const result = await run();
    if (result.error?.code !== DEADLOCK_SQLSTATE || attempt >= DEADLOCK_ATTEMPTS) return result;
  }
}

async function signIn(page: Page, actor: Actor) {
  await page.goto('/login');
  await waitForHydratedPage(page);
  await page.getByLabel(en.auth.loginEmailLabel).fill(actor.email);
  await page.getByLabel(en.auth.loginPasswordLabel, { exact: true }).fill(password);
  await page.getByRole('button', { name: en.auth.loginSubmit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await waitForHydratedPage(page);
}

async function assertNoConfidentialPayload(page: Page, paths: string[], sentinels: string[]) {
  const observed: string[] = [];
  const collect = async (response: import('@playwright/test').Response) => {
    try {
      observed.push(await response.text());
    } catch {
      // Browser may cancel a response while navigating; successful payloads remain collected.
    }
  };
  page.on('response', collect);
  for (const path of paths) {
    const documentResponse = await page.goto(path);
    if (documentResponse) observed.push(await documentResponse.text());
    await page.waitForLoadState('networkidle');
    await waitForHydratedPage(page);
    observed.push(await page.locator('body').innerText());
  }
  page.off('response', collect);
  const payload = observed.join('\n');
  for (const sentinel of sentinels) {
    expect(payload, `confidential sentinel leaked: ${sentinel}`).not.toContain(sentinel);
  }
}

// Clubhouse frames (padel-friend-clubhouse.pen, 390×844): 20px page inset, 350px content, 52px
// controls. Structure is probed with ±1px box checks; the admin section navigation is the only bar
// (x20/y774 350×56, app shell suppressed).
async function openCommunityTab(page: Page) {
  await page
    .getByRole('navigation', { name: en.appShell.navigation })
    .getByRole('link', { name: en.appShell.nav.community, exact: true })
    .click();
  await expect(page).toHaveURL(/\/community\/?(?:\?|$)/);
  await expect(page.getByRole('region', { name: en.communitySurface.place.title })).toBeVisible();
}

/**
 * Traverses one admin screen at 320px using real keyboard focus only: blur once, then advance
 * exclusively with Tab (the settings disclosure opens with Enter at its summary stop). Every
 * visited control is compared against the explicit expected inventory, and every enabled admin
 * control must receive focus with a visible indicator, an accessible name, a ≥44px box fully in
 * the viewport and no overlap with the fixed bottom navigation (center-point hit test). The shared
 * top bar owns the chrome on admin screens, so the global #locale/#theme chips are not Tab stops here.
 * Base UI roving popups (timezone select options) are arrow-key stops by design, not Tab stops,
 * so the traversal requires their trigger but not the popup items. Destructive actions are only
 * focused, never activated.
 */

async function bottomNavGeometry(page: Page) {
  const nav = page.getByRole('navigation', { name: en.communityAdmin.navigation });
  await expect(nav).toBeVisible();
  const acquireBox = async (locator: Locator) => {
    const deadline = Date.now() + 5_000;
    let candidate: Awaited<ReturnType<Locator['boundingBox']>> = null;

    while (Date.now() < deadline) {
      candidate = await locator.boundingBox();
      if (candidate && candidate.width > 0 && candidate.height > 0) {
        return candidate;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    throw new Error(`Timed out waiting for a positive-size bounding box for ${locator.toString()}`);
  };
  const box = await acquireBox(nav);
  // The admin section navigation is the single bar on these screens: 20px page inset, 14px above
  // the bottom edge, 56px tall.
  expect(Math.abs(box.x - pageInset)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y - 774)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.width - contentWidth)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.height - 56)).toBeLessThanOrEqual(1);
  const linksLocator = nav.getByRole('link');
  await expect(linksLocator).toHaveCount(5);
  const links = await linksLocator.all();
  for (const link of links) {
    const linkBox = await acquireBox(link);
    expect(linkBox.height).toBeGreaterThanOrEqual(48);
  }
  expect(await nav.locator('[aria-current="page"]').count()).toBe(1);
  // The app shell bar is suppressed on admin routes: exactly one navigation bar.
  await expect(page.getByRole('navigation', { name: en.appShell.navigation })).toHaveCount(0);
}

async function geometry(page: Page, expectedPending?: string) {
  const section = page.locator('main > section');
  const box = await section.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs(box!.x - pageInset)).toBeLessThanOrEqual(1);
  expect(Math.abs(box!.width - contentWidth)).toBeLessThanOrEqual(1);
  await bottomNavGeometry(page);
  if (expectedPending) {
    // RgqPq: card with a 44px avatar identity row, then a Decline | Approve row of equal buttons.
    const card = page.getByTestId('community-request-card').filter({ hasText: expectedPending });
    const cardBox = await card.boundingBox();
    expect(cardBox).not.toBeNull();
    expect(Math.abs(cardBox!.x - pageInset)).toBeLessThanOrEqual(1);
    expect(Math.abs(cardBox!.width - contentWidth)).toBeLessThanOrEqual(1);
    const avatar = await card.locator('[aria-hidden="true"]').first().boundingBox();
    expect(avatar).not.toBeNull();
    expect(Math.abs(avatar!.width - 44)).toBeLessThanOrEqual(1);
    expect(Math.abs(avatar!.height - 44)).toBeLessThanOrEqual(1);
    const heading = await card.getByRole('heading', { name: expectedPending }).boundingBox();
    const approve = await card
      .getByRole('button', { name: en.communityAdmin.action.approve })
      .boundingBox();
    const deny = await card
      .getByRole('button', { name: en.communityAdmin.action.deny })
      .boundingBox();
    expect(heading).not.toBeNull();
    expect(approve).not.toBeNull();
    expect(deny).not.toBeNull();
    expect(Math.abs(approve!.y - deny!.y)).toBeLessThanOrEqual(1);
    expect(deny!.x).toBeLessThan(approve!.x);
    expect(Math.abs(approve!.width - deny!.width)).toBeLessThanOrEqual(1);
    expect(approve!.y).toBeGreaterThanOrEqual(heading!.y + heading!.height);
    expect(approve!.height).toBeGreaterThanOrEqual(controlHeight - 1);
    expect(deny!.height).toBeGreaterThanOrEqual(controlHeight - 1);
  }
}

async function memberCardGeometry(page: Page) {
  const cards = await page.getByTestId('community-member-card').all();
  expect(cards).toHaveLength(3);
  // wFqGR: one hairline list surface; 68px+ rows with a 36px avatar, separated by dividers.
  const surface = await cards[0]!.locator('xpath=..').boundingBox();
  expect(surface).not.toBeNull();
  expect(Math.abs(surface!.x - pageInset)).toBeLessThanOrEqual(1);
  expect(Math.abs(surface!.width - contentWidth)).toBeLessThanOrEqual(1);
  const boxes = await Promise.all(cards.map((card) => card.boundingBox()));
  for (const [index, box] of boxes.entries()) {
    expect(box).not.toBeNull();
    expect(Math.abs(box!.x - (pageInset + 1))).toBeLessThanOrEqual(1);
    expect(Math.abs(box!.width - (contentWidth - 2))).toBeLessThanOrEqual(1);
    expect(box!.height).toBeGreaterThanOrEqual(68);
    if (index > 0)
      expect(
        Math.abs(box!.y - (boxes[index - 1]!.y + boxes[index - 1]!.height))
      ).toBeLessThanOrEqual(1);
  }
  const avatar = await cards[0]!.locator('[aria-hidden="true"]').first().boundingBox();
  expect(avatar).not.toBeNull();
  expect(Math.abs(avatar!.width - 36)).toBeLessThanOrEqual(1);
  expect(Math.abs(avatar!.height - 36)).toBeLessThanOrEqual(1);
  // The dead disabled invite button is gone from Members (F34); the private invite path remains.
  await expect(page.getByRole('button', { name: /Invite member/ })).toHaveCount(0);
  // The bordered control wraps the input and its leading search icon.
  const search = await page.locator('#admin-member-search').locator('..').boundingBox();
  expect(search).not.toBeNull();
  expect(Math.abs(search!.x - pageInset)).toBeLessThanOrEqual(1);
  expect(Math.abs(search!.width - contentWidth)).toBeLessThanOrEqual(1);
  expect(search!.height).toBeGreaterThanOrEqual(controlHeight - 1);
  for (const status of ['active', 'pending', 'inactive'] as const) {
    const chip = await page
      // Visited filters append a truthful count ("Active · 2"), so match the label as a prefix.
      .getByRole('button', { name: new RegExp(`^${en.communityAdmin.status[status]!}`) })
      .boundingBox();
    expect(chip).not.toBeNull();
    expect(chip!.height).toBeGreaterThanOrEqual(44);
  }
}

async function assertLinkHitArea(link: Locator) {
  const area = await link.evaluate((element) => {
    const pseudo = getComputedStyle(element, '::before');
    return {
      width: Number.parseFloat(pseudo.width),
      height: Number.parseFloat(pseudo.height),
      position: getComputedStyle(element).position
    };
  });
  expect(area.position).toBe('relative');
  expect(area.width).toBeGreaterThanOrEqual(48);
  expect(area.height).toBe(48);
}

async function memberSheetGeometry(page: Page) {
  // jQDkx: bottom sheet over the roster — full-width, bottom-anchored, 28px top radius, 16px inset,
  // 20/800 name, 36px rounded glyph tiles and 56px (60px when described) rows.
  const popup = page.getByTestId('community-member-sheet');
  const box = await popup.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs(box!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(box!.width - 390)).toBeLessThanOrEqual(1);
  expect(Math.abs(box!.y + box!.height - 844)).toBeLessThanOrEqual(1);
  const style = await popup.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { radius: computed.borderTopLeftRadius, bottomRadius: computed.borderBottomLeftRadius };
  });
  expect(style).toEqual({ radius: '28px', bottomRadius: '0px' });
  const title = await popup
    .getByRole('heading')
    .first()
    .evaluate((element) => {
      const computed = getComputedStyle(element);
      return { size: computed.fontSize, weight: computed.fontWeight };
    });
  expect(title).toEqual({ size: '22px', weight: '800' });
  const rows = await popup.locator('[data-sheet-row]').all();
  expect(rows).toHaveLength(3);
  for (const [index, row] of rows.entries()) {
    const rowBox = await row.boundingBox();
    expect(rowBox).not.toBeNull();
    expect(rowBox!.x).toBeGreaterThanOrEqual(box!.x + 16);
    expect(rowBox!.x).toBeLessThanOrEqual(box!.x + 18);
    expect(Math.abs(rowBox!.width - 356)).toBeLessThanOrEqual(2);
    expect(rowBox!.height).toBeGreaterThanOrEqual((index === 0 ? 56 : 60) - 1);
    const glyph = await row.locator('[aria-hidden="true"]').first().boundingBox();
    expect(glyph).not.toBeNull();
    expect(Math.abs(glyph!.width - 40)).toBeLessThanOrEqual(1);
    expect(Math.abs(glyph!.height - 40)).toBeLessThanOrEqual(1);
  }
}

async function backLinkGeometry(page: Page) {
  const link = page.getByRole('link', { name: en.communityAdmin.backToDashboard });
  const linkBox = await link.boundingBox();
  expect(linkBox).not.toBeNull();
  expect(linkBox!.width).toBeGreaterThanOrEqual(44);
  expect(linkBox!.height).toBeGreaterThanOrEqual(44);
  const icon = link.locator('[aria-hidden="true"]');
  const iconBox = await icon.boundingBox();
  expect(iconBox).not.toBeNull();
  expect(
    Math.abs(iconBox!.x + iconBox!.width / 2 - (linkBox!.x + linkBox!.width / 2))
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(iconBox!.y + iconBox!.height / 2 - (linkBox!.y + linkBox!.height / 2))
  ).toBeLessThanOrEqual(1);
}

async function settingsGeometry(page: Page) {
  // N18Mu4: full-width label card, then 52px controls in order, then the 52px save action.
  const rows = [
    ['settings-visibility-label', 48],
    ['settings-visibility-control', controlHeight],
    ['settings-join-policy-control', controlHeight]
  ] as const;
  let previousBottom = 0;
  for (const [selector, minimum] of rows) {
    const box = await page.getByTestId(selector).boundingBox();
    expect(box).not.toBeNull();
    expect(Math.abs(box!.x - pageInset)).toBeLessThanOrEqual(1);
    expect(Math.abs(box!.width - contentWidth)).toBeLessThanOrEqual(1);
    expect(box!.height).toBeGreaterThanOrEqual(minimum - 1);
    expect(box!.y).toBeGreaterThanOrEqual(previousBottom);
    previousBottom = box!.y + box!.height;
  }
  const save = await page.getByRole('button', { name: en.communityAdmin.save }).boundingBox();
  expect(save).not.toBeNull();
  expect(save!.height).toBeGreaterThanOrEqual(controlHeight - 1);
  expect(save!.y).toBeGreaterThanOrEqual(previousBottom);
}

async function venueGeometry(page: Page) {
  const cards = await page.getByTestId('community-venue-card').all();
  expect(cards).toHaveLength(2);
  const boxes = await Promise.all(cards.map((card) => card.boundingBox()));
  // A5Vio: hairline rows in one surface with a 64×52 photo slot, stacked without a gap.
  for (const box of boxes) {
    expect(box).not.toBeNull();
    expect(Math.abs(box!.x - pageInset)).toBeLessThanOrEqual(2);
    expect(Math.abs(box!.width - contentWidth)).toBeLessThanOrEqual(2);
  }
  expect(Math.abs(boxes[1]!.y - (boxes[0]!.y + boxes[0]!.height))).toBeLessThanOrEqual(2);
  const photo = await cards[0]!.locator('[aria-hidden="true"], img').first().boundingBox();
  expect(photo).not.toBeNull();
  expect(Math.abs(photo!.width - 64)).toBeLessThanOrEqual(1);
  expect(Math.abs(photo!.height - 52)).toBeLessThanOrEqual(1);
  const note = await page.getByText(en.communityAdmin.venue.historyNote).boundingBox();
  expect(note).not.toBeNull();
  expect(Math.abs(note!.x - pageInset)).toBeLessThanOrEqual(1);
  expect(Math.abs(note!.width - contentWidth)).toBeLessThanOrEqual(1);
  expect(note!.y).toBeGreaterThanOrEqual(boxes[1]!.y + boxes[1]!.height);
  // Inline Add (A5Vio): the heading and the save control sit below the rows.
  const add = await page
    .getByRole('heading', { level: 3, name: en.communityAdmin.venue.add })
    .boundingBox();
  expect(add).not.toBeNull();
  expect(add!.y).toBeGreaterThanOrEqual(boxes[1]!.y + boxes[1]!.height);
  const save = await page.getByRole('button', { name: en.communityAdmin.save }).boundingBox();
  expect(save).not.toBeNull();
  expect(save!.height).toBeGreaterThanOrEqual(controlHeight - 1);
  const archive = await cards[0]!
    .getByRole('button', { name: en.communityAdmin.venue.archive })
    .boundingBox();
  expect(archive).not.toBeNull();
  // F62: compact inline row action, not a full-width control; still a >=44px target.
  expect(archive!.height).toBeGreaterThanOrEqual(44);
  expect(archive!.width).toBeLessThan(contentWidth / 2);
}

async function auditGeometry(page: Page) {
  const cards = await page.getByTestId('community-audit-event').all();
  expect(cards).toHaveLength(3);
  const boxes = await Promise.all(cards.map((card) => card.boundingBox()));
  // E5CS5K: one hairline log surface with divided entries led by a 10px dot.
  const surface = await cards[0]!.locator('xpath=..').boundingBox();
  expect(surface).not.toBeNull();
  expect(Math.abs(surface!.x - pageInset)).toBeLessThanOrEqual(1);
  expect(Math.abs(surface!.width - contentWidth)).toBeLessThanOrEqual(1);
  for (const [index, box] of boxes.entries()) {
    expect(box).not.toBeNull();
    expect(Math.abs(box!.x - (pageInset + 1))).toBeLessThanOrEqual(1);
    expect(Math.abs(box!.width - (contentWidth - 2))).toBeLessThanOrEqual(1);
    if (index > 0)
      expect(
        Math.abs(box!.y - (boxes[index - 1]!.y + boxes[index - 1]!.height))
      ).toBeLessThanOrEqual(1);
  }
  const dot = await cards[0]!.locator('[aria-hidden="true"]').first().boundingBox();
  expect(dot).not.toBeNull();
  expect(Math.abs(dot!.width - 10)).toBeLessThanOrEqual(1);
}

test('real admin requests, membership, settings, venues and audit stay protected and responsive', async ({
  browser,
  page
}) => {
  test.setTimeout(120_000);
  const owner = await createActor('Owner Admin');
  const request = await createActor('Pending Player');
  const backup = await createActor('Backup Admin');
  const communityName = `Padel ${crypto.randomUUID().slice(0, 5)}`;
  const created = await owner.client.rpc('create_community', {
    p_name: communityName,
    p_visibility: 'public',
    p_join_policy: 'admin_approval'
  });
  if (created.error || typeof created.data !== 'string')
    throw created.error ?? new Error('Community fixture creation failed');
  const communityId = created.data;
  const joined = await request.client.rpc('join_public_community', {
    p_community_id: communityId
  });
  if (joined.error) throw joined.error;
  expect(joined.data).toMatchObject([{ status: 'pending' }]);
  const backupMembership = await trustedClient()
    .from('community_members')
    .insert({ community_id: communityId, user_id: backup.id, role: 'member', status: 'active' })
    .select('id')
    .single();
  if (backupMembership.error) throw backupMembership.error;
  // Second real venue (admin RLS insert) so the venues screen shows the supported two-card
  // structure of the A5Vio frame instead of masking it away; "South Court" sorts after the
  // UI-created "North Court" so card order stays deterministic.
  const seededVenue = await trustedClient()
    .from('community_venues')
    .insert({
      community_id: communityId,
      created_by: owner.id,
      name: 'South Court',
      address: 'Madrid',
      maps_url: 'https://maps.example.test/south-court'
    })
    .select('id')
    .single();
  if (seededVenue.error) throw seededVenue.error;
  const pending = await owner.client.rpc('search_community_members', {
    p_community_id: communityId,
    p_query: '',
    p_status: 'pending',
    p_offset: 0,
    p_limit: 50
  });
  if (pending.error || pending.data?.length !== 1)
    throw pending.error ?? new Error('Pending fixture rows missing');

  const guestContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1
  });
  const guest = await guestContext.newPage();
  await guest.goto(`/community/${communityId}/admin/audit`);
  await expect(guest).toHaveURL(/\/login\?next=/);
  await guestContext.close();

  await signIn(page, owner);
  const route = `/community/${communityId}/admin`;
  const requestsEntry = {
    name: en.communitySurface.joinRequests_one.replace('{{count}}', '1')
  };
  // Home, where an admin lands, says so first.
  await expect(page.getByRole('link', requestsEntry)).toHaveAttribute('href', `${route}/requests`);
  await openCommunityTab(page);
  const adminLink = page.getByRole('link', requestsEntry);
  await expect(adminLink).toHaveAttribute('href', `${route}/requests`);
  await adminLink.click();
  await waitForHydratedPage(page);
  await expect(page.getByRole('heading', { name: en.communityAdmin.title.requests })).toBeVisible();
  await geometry(page, 'Pending Player');
  for (const name of ['Pending Player']) {
    const card = page.getByTestId('community-request-card').filter({ hasText: name });
    await card.getByRole('button', { name: en.communityAdmin.action.approve }).click();
    await expect(page.getByText('Request approved.')).toBeVisible();
  }
  const rows = await owner.client.rpc('search_community_members', {
    p_community_id: communityId,
    p_query: '',
    p_offset: 0,
    p_limit: 50
  });
  if (rows.error || !rows.data) throw rows.error ?? new Error('Community roster unavailable');
  const roster: Database['public']['Functions']['search_community_members']['Returns'] = rows.data;
  const backupRow = roster.find((row) => row.user_id === backup.id);
  const requestRow = roster.find((row) => row.user_id === request.id);
  const ownerRow = roster.find((row) => row.user_id === owner.id);
  if (!backupRow || !requestRow || !ownerRow) throw new Error('Expected fixture member not found');

  await page.goto(`${route}/members`);
  await waitForHydratedPage(page);
  await page.getByRole('heading', { name: en.communityAdmin.title.members }).waitFor();
  await geometry(page);
  await backLinkGeometry(page);
  await memberCardGeometry(page);
  await assertLinkHitArea(page.getByRole('link', { name: 'Backup Admin' }));
  // Roster state (search) must survive opening and closing the sheet over it.
  await page.locator('#admin-member-search').fill('Backup');
  await expect(page.getByTestId('community-member-card')).toHaveCount(1);
  await page.getByRole('link', { name: 'Backup Admin' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/members/${backupRow.membership_id}$`));
  const sheet = page.getByRole('dialog', { name: 'Backup Admin' });
  await expect(sheet).toBeVisible();
  await memberSheetGeometry(page);
  // The live roster stays mounted behind the sheet but is inert to assistive tech and focus.
  await expect(page.getByTestId('community-member-card')).toBeAttached();
  await expect(page.getByRole('link', { name: 'Backup Admin' })).toHaveCount(0);
  // History-originated close: Back semantics, roster state and focus restored to the row.
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/admin\/members$/);
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#admin-member-search')).toHaveValue('Backup');
  await expect(page.getByRole('link', { name: 'Backup Admin' })).toBeFocused();
  await page.getByRole('link', { name: 'Backup Admin' }).click();
  await expect(sheet).toBeVisible();
  await page.getByRole('button', { name: en.communityAdmin.action.promote }).click();
  await expect(page.getByText('Admin role granted.')).toBeVisible();
  // Role change refreshes the sheet's role-based rows (and the live roster behind it).
  await expect(page.getByRole('button', { name: en.communityAdmin.action.demote })).toBeVisible();
  // Reload keeps the route-derived sheet open (SSR + hydration).
  await page.reload();
  await waitForHydratedPage(page);
  await expect(sheet).toBeVisible();
  // Deep link without a roster history entry: close falls back to Members with heading focus.
  await page.goto(`${route}/audit`);
  await page.goto(`${route}/members/${backupRow.membership_id}`);
  await waitForHydratedPage(page);
  await expect(sheet).toBeVisible();
  await page.getByRole('button', { name: en.communityAdmin.sheetClose }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/admin\/members$/);
  await expect(page.getByRole('heading', { name: en.communityAdmin.title.members })).toBeFocused();

  const memberContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const memberPage = await memberContext.newPage();
  await signIn(memberPage, request);
  await openCommunityTab(memberPage);
  await expect(memberPage.locator('a[href*="/admin"]')).toHaveCount(0);
  await memberPage.goto(`${route}/members`);
  await expect(
    memberPage.getByRole('heading', { name: en.communityAdmin.accessDeniedTitle })
  ).toBeVisible();
  await memberContext.close();

  await page.goto(`${route}/settings`);
  await waitForHydratedPage(page);
  await geometry(page);
  await settingsGeometry(page);
  await page.getByText(en.communityAdmin.settings.details).click();
  await page.getByLabel(en.communityAdmin.settings.city).fill('Madrid');
  await page.getByRole('button', { name: en.communityAdmin.save }).click();
  await expect(page.getByText('Community settings saved.')).toBeVisible();
  // The shared top bar owns the admin chrome (F38): the floating locale/theme chips step aside, so
  // the persisted locale cookie (set through the chips on unmarked routes) drives the language.
  await expect(page.locator('#locale')).toBeHidden();
  const switchLocale = async (locale: string) => {
    await page
      .context()
      .addCookies([{ name: 'locale', value: locale, url: 'http://127.0.0.1:4173' }]);
    await page.reload();
    await waitForHydratedPage(page);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
  };
  for (const [locale, copy] of [
    ['es', es],
    ['pt-BR', pt]
  ] as const) {
    await switchLocale(locale);
    await expect(
      page.getByRole('heading', { name: copy.communityAdmin.title.settings })
    ).toBeVisible();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const [locale, copy] of [
    ['en', en],
    ['pt-BR', pt],
    ['es', es]
  ] as const) {
    await switchLocale(locale);
    await expect(
      page.getByRole('heading', { name: copy.communityAdmin.title.settings })
    ).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await switchLocale('en');
  await page.context().addCookies([{ name: 'locale', value: 'en', url: 'http://127.0.0.1:4173' }]);
  await page.waitForLoadState('networkidle');
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.goto(`${route}/venues`);
  await page.context().addCookies([{ name: 'locale', value: 'en', url: 'http://127.0.0.1:4173' }]);
  await page.reload();
  await waitForHydratedPage(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await geometry(page);
  await page.getByLabel(en.communityAdmin.venue.name).fill('North Court');
  await page.getByLabel(en.communityAdmin.venue.address).fill('Madrid');
  await page.getByLabel(en.communityAdmin.venue.mapsUrl).fill('https://maps.example.test/court');
  await page.getByRole('button', { name: en.communityAdmin.save }).click();
  await expect(page.getByRole('heading', { name: 'North Court' })).toBeVisible();
  await page.reload();
  await waitForHydratedPage(page);
  await venueGeometry(page);
  // The shared text link is its own 44px target.
  const openMap = await page
    .getByRole('link', { name: en.communityAdmin.venue.openMap })
    .first()
    .boundingBox();
  expect(openMap!.width).toBeGreaterThanOrEqual(44);
  expect(openMap!.height).toBeGreaterThanOrEqual(44);
  await page
    .getByTestId('community-venue-card')
    .first()
    .getByRole('button', { name: en.communityAdmin.venue.archive })
    .click();
  await expect(page.getByText('Venue archived.')).toBeVisible();

  await page.goto(`${route}/audit`);
  await waitForHydratedPage(page);
  await auditGeometry(page);
  await expect(page.getByText(/Actor identity unavailable ·/).first()).toBeVisible();
  await expect(page.getByText(/League result corrected/)).toHaveCount(0);
  await page.getByRole('button', { name: en.communityAdmin.loadMore }).click();
  const openMember = await page
    .getByRole('link', { name: en.communityAdmin.audit.openMember })
    .first()
    .boundingBox();
  expect(openMember!.width).toBeGreaterThanOrEqual(44);
  expect(openMember!.height).toBeGreaterThanOrEqual(44);

  await page.goto(`${route}/members/${crypto.randomUUID()}`);
  await waitForHydratedPage(page);
  // The missing member renders as an error sheet over the live roster (one page main behind it).
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: en.communityAdmin.title.member })
  ).toBeVisible();
  await expect(page.locator('main')).toHaveCount(1);

  await page.goto(`${route}/members/${ownerRow.membership_id}`);
  await waitForHydratedPage(page);
  await page.getByRole('button', { name: en.communityAdmin.action.demote }).click();
  await page.getByRole('button', { name: en.communityAdmin.confirmAction }).click();
  await expect(
    page.getByRole('heading', { name: en.communityAdmin.accessDeniedTitle })
  ).toBeVisible();
  expect(requestRow.status).toBe('active');
});

test('unauthorized community admin routes never disclose confidential fixture payloads', async ({
  browser
}) => {
  test.setTimeout(120_000);
  const suffix = crypto.randomUUID();
  const ownerName = `Private Owner ${suffix.slice(0, 8)}`;
  const activeName = `Private Active ${suffix.slice(0, 8)}`;
  const pendingName = `Private Pending ${suffix.slice(0, 8)}`;
  const owner = await createActor(ownerName);
  const active = await createActor(activeName);
  const pending = await createActor(pendingName);
  const outsider = await createActor(`Private Outsider ${suffix.slice(0, 8)}`);
  const confidential = {
    description: `PRIVATE_DESCRIPTION_${suffix}`,
    setting: `PRIVATE_SETTING_${suffix}`,
    venue: `PRIVATE_VENUE_${suffix}`,
    address: `PRIVATE_ADDRESS_${suffix}`,
    audit: `PRIVATE_AUDIT_${suffix}`
  };
  const community = await owner.client.rpc('create_community', {
    p_name: `Private ${suffix.slice(0, 8)}`,
    p_visibility: 'private',
    p_description: confidential.description,
    p_join_policy: 'admin_approval'
  });
  if (community.error || typeof community.data !== 'string')
    throw community.error ?? new Error('Private community fixture creation failed');
  const communityId = community.data;
  const ownerCommunity = await trustedClient()
    .from('communities')
    .update({ settings: { confidential: confidential.setting } })
    .eq('id', communityId);
  if (ownerCommunity.error) throw ownerCommunity.error;
  const activeMembership = await trustedClient()
    .from('community_members')
    .insert({ community_id: communityId, user_id: active.id, role: 'member', status: 'active' })
    .select('id')
    .single();
  if (activeMembership.error) throw activeMembership.error;
  const pendingMembership = await trustedClient()
    .from('community_members')
    .insert({ community_id: communityId, user_id: pending.id, role: 'member', status: 'pending' })
    .select('id')
    .single();
  if (pendingMembership.error) throw pendingMembership.error;
  const venue = await trustedClient()
    .from('community_venues')
    .insert({
      community_id: communityId,
      created_by: owner.id,
      name: confidential.venue,
      address: confidential.address,
      maps_url: 'https://maps.example.test/private'
    })
    .select('id')
    .single();
  if (venue.error) throw venue.error;
  const auditRows = await owner.client
    .from('community_audit_log')
    .select('id, entity_id')
    .eq('community_id', communityId);
  if (auditRows.error || !auditRows.data?.length)
    throw auditRows.error ?? new Error('Expected private community audit fixture');
  const ownerRoster = await owner.client.rpc('search_community_members', {
    p_community_id: communityId,
    p_query: '',
    p_offset: 0,
    p_limit: 50
  });
  if (
    ownerRoster.error ||
    !ownerRoster.data?.some((row: { user_id: string }) => row.user_id === active.id)
  )
    throw ownerRoster.error ?? new Error('Owner could not observe confidential roster fixture');

  const base = `/community/${communityId}/admin`;
  const destinations = [
    `${base}/requests`,
    `${base}/members`,
    `${base}/members/${activeMembership.data.id}`,
    `${base}/settings`,
    `${base}/venues`,
    `${base}/audit`
  ];
  const sentinels = [
    activeName,
    pendingName,
    confidential.description,
    confidential.setting,
    confidential.venue,
    confidential.address,
    pendingMembership.data.id,
    venue.data.id,
    ...auditRows.data
      .flatMap((row: { id: string; entity_id: string }) => [row.id, row.entity_id])
      .filter((id: string) => id !== communityId && id !== activeMembership.data.id)
  ];

  // Owner must be able to observe fixture values before the same payloads are tested against denials.
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await signIn(ownerPage, owner);
  await ownerPage.goto(`${base}/venues`);
  await waitForHydratedPage(ownerPage);
  await expect(ownerPage.getByRole('heading', { name: confidential.venue })).toBeVisible();
  await ownerPage.goto(`${base}/members`);
  await waitForHydratedPage(ownerPage);
  await expect(ownerPage.getByText(activeName)).toBeVisible();
  await ownerPage.goto(`${base}/settings`);
  await waitForHydratedPage(ownerPage);
  await ownerPage.getByText(en.communityAdmin.settings.details).click();
  await expect(ownerPage.locator('#community-admin-description')).toHaveValue(
    confidential.description
  );
  await ownerContext.close();

  const guestContext = await browser.newContext();
  const guestPage = await guestContext.newPage();
  await assertNoConfidentialPayload(guestPage, destinations, sentinels);
  await guestContext.close();
  for (const actor of [active, pending, outsider]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signIn(page, actor);
    await assertNoConfidentialPayload(page, destinations, sentinels);
    await context.close();
  }
});
