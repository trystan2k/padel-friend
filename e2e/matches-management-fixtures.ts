import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { matchPhotoFixture } from '../test/helpers/match-photo-fixtures';
import { waitForHydratedPage } from './auth-helpers';
import { serializeMatchFixtureSql, withDeadlockRetry } from './match-fixture-sql';
import { spawnTestSql, testSupabaseConfig } from './test-supabase-config';
import enCopy from '../src/locales/en/translation.json' with { type: 'json' };
import ptCopy from '../src/locales/pt-BR/translation.json' with { type: 'json' };
import esCopy from '../src/locales/es/translation.json' with { type: 'json' };

export const en = enCopy;
export const copies = { en: enCopy, 'pt-BR': ptCopy, es: esCopy };
export const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{{${k}}}`, String(v)), text);
export type Actor = { id: string; email: string; name: string; client: SupabaseClient };
type SignedInState = Awaited<ReturnType<BrowserContext['storageState']>>;
// Half the local Auth access-token lifetime (3600s): a replayed state never needs a refresh, so no
// context rotates the shared refresh token and trips Auth reuse detection for later contexts.
const SIGNED_IN_STATE_MAX_AGE_MS = 30 * 60_000;
type EventOptions = {
  id?: string;
  price_minor?: number;
  currency?: string;
  payment_note?: string;
  court_notes?: string;
  maps_url?: string;
  maximum_registrations?: number;
  team_assignment_mode?: 'PREDEFINED_TEAMS' | 'POST_MATCH_TEAMS';
};
const sqlText = (value: string) => `'${value.replaceAll("'", "''")}'`;
type Row = Record<string, unknown>;

// Same local CLI/SQL boundary as matches-registration.spec.ts. No Vitest imports
// (the integration SQL helper imports Vitest and cannot run in Playwright).
export function sql(query: string): Promise<Row[]> {
  return withDeadlockRetry(() => runSql(query));
}

function runSql(query: string): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    const child = spawnTestSql(serializeMatchFixtureSql(query));
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString();
    });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Local SQL failed (${code}): ${out}\n${err}`));
        return;
      }
      const start = out.indexOf('[');
      const end = out.lastIndexOf(']');
      if (start < 0) {
        resolve([]);
        return;
      }
      try {
        const parsed: unknown = JSON.parse(out.slice(start, end + 1));
        if (
          !Array.isArray(parsed) ||
          !parsed.every(
            (row): row is Row => typeof row === 'object' && row !== null && !Array.isArray(row)
          )
        )
          throw new Error('Invalid local SQL row response');
        resolve(parsed);
      } catch (error) {
        reject(error);
      }
    });
  });
}

const fixtureTriggers = {
  matchEventImmutable: ['public.match_events', 'match_event_immutable'],
  resultProposalVersionImmutable: [
    'public.match_event_result_proposal_versions',
    'match_result_proposal_version_immutable'
  ],
  resultProposalTransitionGuard: [
    'public.match_event_result_proposals',
    'match_result_proposal_transition_guard'
  ]
} as const;

type FixtureTrigger = keyof typeof fixtureTriggers;

/** Keep test-only trigger bypasses, fixture mutation, and restoration transaction-atomic. */
export async function sqlWithFixtureTriggersDisabled(
  triggers: readonly FixtureTrigger[],
  statements: readonly string[]
): Promise<void> {
  const uniqueTriggers = [...new Set(triggers)];
  if (uniqueTriggers.length === 0 || statements.length === 0)
    throw new Error('Fixture trigger bypass requires triggers and mutation statements');

  const disableStatements = uniqueTriggers.map((name) => {
    const [table, trigger] = fixtureTriggers[name];
    return `alter table ${table} disable trigger ${trigger}`;
  });
  const enableStatements = [...uniqueTriggers].reverse().map((name) => {
    const [table, trigger] = fixtureTriggers[name];
    return `alter table ${table} enable trigger ${trigger}`;
  });
  await sql(`do $fixture$ begin
    ${[...disableStatements, ...statements, ...enableStatements].join(';\n    ')};
  end $fixture$;`);
}

export async function fixtures(
  browser: Browser,
  identities: {
    creatorName?: string;
    memberNames?: string[];
    memberCount?: number;
    communityName?: string;
  } = {}
) {
  const { url, key } = testSupabaseConfig();
  const actors: Actor[] = [];
  const contexts: BrowserContext[] = [];
  const photos: string[] = [];
  async function actor(name: string) {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const email = `match-management-${crypto.randomUUID()}@test.local`;
    const result = await client.auth.signUp({ email, password: 'Password123!' });
    if (result.error || !result.data.session || !result.data.user)
      throw result.error ?? new Error('No local session');
    const who = { id: result.data.user.id, email, name, client };
    actors.push(who);
    const onboard = await client.rpc('onboard_player', {
      p_display_name: name,
      p_preferred_side: 'EITHER',
      p_initial_level: 3.2
    });
    if (onboard.error) throw onboard.error;
    return who;
  }
  const creator = await actor(identities.creatorName ?? 'Management Host');
  const created = await creator.client.rpc('create_community', {
    p_name: identities.communityName ?? `Management ${crypto.randomUUID().slice(0, 8)}`,
    p_visibility: 'public',
    p_join_policy: 'instant'
  });
  if (created.error || typeof created.data !== 'string')
    throw created.error ?? new Error('No community');
  const community = created.data;
  const members: Actor[] = [];
  for (let i = 1; i <= (identities.memberCount ?? 10); i++) {
    const member = await actor(identities.memberNames?.[i - 1] ?? `Management Player ${i}`);
    const joined = await member.client.rpc('join_public_community', { p_community_id: community });
    if (joined.error) throw joined.error;
    members.push(member);
  }
  const guest = await actor('Management Guest');
  const signedInStates = new Map<string, { state: SignedInState; capturedAt: number }>();
  async function context(
    locale: keyof typeof copies,
    width: number,
    theme: 'light' | 'dark',
    height: number,
    storageState?: SignedInState
  ) {
    const opened = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      colorScheme: theme,
      // Chromium requires explicit permission for signed local Storage images.
      permissions: ['local-network-access'],
      serviceWorkers: 'block',
      storageState
    });
    contexts.push(opened);
    await opened.addCookies([
      { name: 'locale', value: locale, url: 'http://127.0.0.1:4173' },
      { name: 'theme', value: theme, url: 'http://127.0.0.1:4173' }
    ]);
    return opened;
  }
  async function page(
    who: Actor,
    locale: keyof typeof copies = 'en',
    width = 390,
    theme: 'light' | 'dark' = 'light',
    height = 844
  ) {
    const p = await (await context(locale, width, theme, height)).newPage();
    await p.goto('/login');
    await waitForHydratedPage(p);
    const copy = copies[locale];
    await p.getByLabel(copy.auth.loginEmailLabel).fill(who.email);
    await p.getByLabel(copy.auth.loginPasswordLabel, { exact: true }).fill('Password123!');
    await p.getByRole('button', { name: copy.auth.loginSubmit }).click();
    // The post-login navigation is the authoritative signal; the default 5s budget loses to saturated workers.
    await expect(p).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
    await waitForHydratedPage(p);
    return p;
  }
  /** One real UI login per actor; locale and theme stay per-context cookies, never shared state. */
  async function signedInState(who: Actor) {
    const cached = signedInStates.get(who.id);
    if (cached && Date.now() - cached.capturedAt < SIGNED_IN_STATE_MAX_AGE_MS) return cached.state;
    const source = (await page(who)).context();
    const { cookies, origins } = await source.storageState();
    await closePages([source]);
    const state = {
      cookies: cookies.filter(({ name }) => name !== 'locale' && name !== 'theme'),
      origins
    };
    signedInStates.set(who.id, { state, capturedAt: Date.now() });
    return state;
  }
  /**
   * Blank page in a fresh context carrying the actor's scoped signed-in state. The first capture
   * already proved the login on /dashboard; callers navigate with open() and assert authed state.
   */
  async function signedInPage(
    who: Actor,
    locale: keyof typeof copies = 'en',
    width = 390,
    theme: 'light' | 'dark' = 'light',
    height = 844
  ) {
    const state = await signedInState(who);
    return (await context(locale, width, theme, height, state)).newPage();
  }
  /** Closes the given (default: every open) fixture context and stops tracking it. */
  async function closePages(targets: readonly BrowserContext[] = [...contexts]) {
    const kept = contexts.filter((tracked) => !targets.includes(tracked));
    contexts.splice(0, contexts.length, ...kept);
    await Promise.all(targets.map((target) => target.close()));
  }
  async function event(
    count = 9,
    invites: Actor[] = [],
    capacity: number | null = null,
    options: EventOptions = {}
  ) {
    const id = options.id ?? crypto.randomUUID();
    const photoPath = matchPhotoFixture(community, id, creator.id).path.replace(/\.webp$/, '.jpg');
    // Pinned source photo: no network dependency during browser certification.
    const uploaded = await creator.client.storage
      .from('match-event-photos')
      .upload(
        photoPath,
        readFileSync(new URL('../test/helpers/fixtures/venue-court.jpg', import.meta.url)),
        { contentType: 'image/jpeg' }
      );
    if (uploaded.error) throw uploaded.error;
    photos.push(photoPath);
    await sql(`do $$ begin
      insert into public.match_events(id,community_id,created_by,starts_at,timezone,event_type,visibility,team_assignment_mode,venue_name,maps_url,photo_path,restriction_enabled,maximum_registrations,registration_cutoff_at,price_minor,currency,payment_note,court_notes)
      values ('${id}','${community}','${creator.id}','2030-11-01T22:00:00Z','UTC','friendly','community_open','${options.team_assignment_mode ?? 'POST_MATCH_TEAMS'}','Management court',${sqlText(options.maps_url ?? 'https://maps.google.com/maps/place/management')},'${photoPath}',false,${options.maximum_registrations ?? capacity ?? 'null'},'2030-10-31T22:00:00Z',${options.price_minor ?? 'null'},${options.currency ? sqlText(options.currency) : 'null'},${options.payment_note ? sqlText(options.payment_note) : 'null'},${options.court_notes ? sqlText(options.court_notes) : 'null'});
      ${members
        .slice(0, count - 1)
        .map(
          (a) =>
            `perform set_config('request.jwt.claim.sub','${a.id}',true); perform public.submit_match_registration('${id}');`
        )
        .join('\n')}
      ${invites.map((a) => `insert into public.match_event_invites(match_event_id,invitee_user_id,invited_by) values ('${id}','${a.id}','${creator.id}');`).join('\n')}
      end $$;`);
    return id;
  }
  async function open(p: Page, id: string) {
    await p.goto(`/matches/${id}`);
    await waitForHydratedPage(p);
  }
  async function rpc(who: Actor, name: string, args: Record<string, unknown>) {
    // Same bounded retry as sql(): a deadlock victim or a replay racing another worker's cleanup
    // rolled back completely, so repeating the command is safe.
    let result = await who.client.rpc(name, args);
    for (
      let tries = 1;
      tries < 3 &&
      result.error &&
      (result.error.code === '40P01' || /Incomplete player state/.test(result.error.message));
      tries++
    )
      result = await who.client.rpc(name, args);
    expect(result.error, name).toBeNull();
    return result.data as unknown;
  }
  async function attempt(id: string, who: Actor) {
    const rows = await sql(
      `select current_attempt_id::text as id from public.match_event_registrations where match_event_id='${id}' and user_id='${who.id}'`
    );
    return String(rows[0]?.id);
  }
  async function notifications(who: Actor, kind: string, id: string) {
    const result = await who.client
      .from('notifications')
      .select('id')
      .eq('kind', kind)
      .eq('target_id', id);
    if (result.error) throw result.error;
    return result.data ?? [];
  }
  async function notice(
    p: Page,
    who: Actor,
    kind: keyof typeof en.notifications.kinds,
    id: string
  ) {
    const rows = await notifications(who, kind, id);
    expect(rows).toHaveLength(1);
    await p.goto(`/notifications/${rows[0]!.id}`);
    await waitForHydratedPage(p);
    await expect(
      p.getByRole('heading', {
        level: 1,
        name: en.notifications.kinds[kind]
      })
    ).toBeVisible();
    await p.getByRole('link', { name: en.notifications.match.openEvent }).click();
    await expect(p).toHaveURL(new RegExp(`/matches/${id}$`));
    await waitForHydratedPage(p);
  }
  async function cutoff(id: string) {
    // One narrow fixture transaction: legitimate DB-clock deadline, unchanged
    // future start, production internal processor; no clock/GUC overrides.
    await sqlWithFixtureTriggersDisabled(
      ['matchEventImmutable'],
      [
        `update public.match_events
          set registration_cutoff_at=clock_timestamp()-interval '1 minute'
        where id='${id}'`,
        `perform public.process_match_event_registration_cutoff('${id}')`
      ]
    );
  }
  async function clearEvents() {
    // Keep table-wide trigger state private to this transaction. Other workers' fixture writes
    // block on the DDL locks and resume only after every guard has been restored.
    await sql(`do $$ begin
      -- Parent-first relation locks match the registration/submission writers.
      lock table public.player_profiles, public.match_events, public.match_event_registration_state in share row exclusive mode;
      alter table public.match_event_result_proposal_versions disable trigger match_result_proposal_version_immutable;
      alter table public.match_event_result_reviews disable trigger match_result_review_immutable;
      alter table public.match_event_result_proposals disable trigger match_result_proposal_transition_guard;
      alter table public.match_event_result_proposals disable trigger match_result_proposal_pointer_integrity;
      alter table public.match_event_result_confirmations disable trigger match_result_confirmation_insert_guard;
      alter table public.match_event_result_confirmations disable trigger match_result_confirmation_pointer_integrity;
      alter table public.match_events disable trigger match_event_immutable;
      alter table public.match_event_invites disable trigger match_invite_immutable;
      alter table public.match_event_registrations disable trigger match_registration_identity_guard;
      alter table public.match_event_registration_attempts disable trigger match_attempt_history_guard;
      alter table public.match_event_registration_attempts disable trigger match_attempt_final_state;
      alter table public.match_event_registrations disable trigger match_registration_final_state;
      alter table public.match_event_audit_log disable trigger match_audit_immutable;
      -- Delete only lifecycle rows attached to this fixture's owned events.
      delete from public.notifications where community_id='${community}';
      delete from public.match_event_result_processing_state where proposal_id in (
        select id from public.match_event_result_proposals where match_event_id in
          (select id from public.match_events where community_id='${community}')
      );
      delete from public.match_event_result_reviews where proposal_id in (
        select id from public.match_event_result_proposals where match_event_id in
          (select id from public.match_events where community_id='${community}')
      );
      delete from public.match_event_audit_log where community_id='${community}';
      -- Immutable rating evidence points at the confirmations below (ON DELETE RESTRICT).
      alter table public.player_rating_event_calculations disable trigger player_rating_calculations_immutable;
      alter table public.player_rating_events disable trigger player_rating_events_immutable;
      alter table public.player_rating_event_sources disable trigger player_rating_event_sources_immutable;
      delete from public.player_rating_event_calculations where rating_event_id in (
        select id from public.player_rating_events where match_event_id in
          (select id from public.match_events where community_id='${community}')
      );
      delete from public.player_rating_event_sources where rating_event_id in (
        select id from public.player_rating_events where match_event_id in
          (select id from public.match_events where community_id='${community}')
      );
      delete from public.player_rating_events where match_event_id in
        (select id from public.match_events where community_id='${community}');
      alter table public.player_rating_event_sources enable trigger player_rating_event_sources_immutable;
      alter table public.player_rating_events enable trigger player_rating_events_immutable;
      alter table public.player_rating_event_calculations enable trigger player_rating_calculations_immutable;
      delete from public.match_event_result_confirmations where match_event_id in
        (select id from public.match_events where community_id='${community}');
      delete from public.match_event_result_proposal_versions where proposal_id in (
        select id from public.match_event_result_proposals where match_event_id in
          (select id from public.match_events where community_id='${community}')
      );
      delete from public.match_event_result_proposals where match_event_id in
        (select id from public.match_events where community_id='${community}');
      delete from public.match_event_invites where match_event_id in (select id from public.match_events where community_id='${community}');
      delete from public.match_event_management_commands where match_event_id in (select id from public.match_events where community_id='${community}');
      update public.match_event_registrations set current_attempt_id=null where match_event_id in (select id from public.match_events where community_id='${community}');
      delete from public.match_event_registration_attempts where match_event_id in (select id from public.match_events where community_id='${community}');
      delete from public.match_event_registrations where match_event_id in (select id from public.match_events where community_id='${community}');
      delete from public.match_event_registration_state where match_event_id in (select id from public.match_events where community_id='${community}');
      -- Add-player ledger rows reference the events (ON DELETE RESTRICT).
      delete from public.match_player_add_recipient_sends where operation_id in (
        select o.id from public.match_player_add_operations o where o.match_event_id in
          (select id from public.match_events where community_id='${community}'));
      delete from public.match_player_add_operations where match_event_id in
        (select id from public.match_events where community_id='${community}');
      delete from public.match_player_add_throttle_hits where match_event_id in
        (select id from public.match_events where community_id='${community}');
      -- Provisional identities reference their source event. Removing them in this very transaction
      -- keeps every confirmed result's player set complete for concurrent rating replays.
      alter table public.player_rating_initializations disable trigger player_rating_initializations_immutable;
      delete from public.player_rating_initializations where user_id in (
        select p.user_id from public.player_profiles p where p.source_match_event_id in
          (select id from public.match_events where community_id='${community}'));
      alter table public.player_rating_initializations enable trigger player_rating_initializations_immutable;
      alter table public.player_profiles disable trigger player_profile_provenance_guard;
      delete from public.player_profiles where source_match_event_id in
        (select id from public.match_events where community_id='${community}');
      alter table public.player_profiles enable trigger player_profile_provenance_guard;
      alter table public.community_members disable trigger community_member_guard;
      delete from public.community_members where source_match_event_id in
        (select id from public.match_events where community_id='${community}');
      alter table public.community_members enable trigger community_member_guard;
      delete from public.match_events where community_id='${community}';
       -- Force deferred FK/pointer checks before restoring the table guards in
       -- this transaction; otherwise PostgreSQL rejects ALTER TABLE.
       set constraints all immediate;
       alter table public.match_event_result_proposal_versions enable trigger match_result_proposal_version_immutable;
       alter table public.match_event_result_reviews enable trigger match_result_review_immutable;
       alter table public.match_event_result_proposals enable trigger match_result_proposal_transition_guard;
       alter table public.match_event_result_proposals enable trigger match_result_proposal_pointer_integrity;
       alter table public.match_event_result_confirmations enable trigger match_result_confirmation_insert_guard;
       alter table public.match_event_result_confirmations enable trigger match_result_confirmation_pointer_integrity;
       alter table public.match_events enable trigger match_event_immutable;
      alter table public.match_event_invites enable trigger match_invite_immutable;
      alter table public.match_event_registrations enable trigger match_registration_identity_guard;
      alter table public.match_event_registrations enable trigger match_registration_final_state;
      alter table public.match_event_registration_attempts enable trigger match_attempt_history_guard;
       alter table public.match_event_registration_attempts enable trigger match_attempt_final_state;
       alter table public.match_event_audit_log enable trigger match_audit_immutable;
       end $$;`);
    // Delete real bytes through Storage after event detachment commits, while
    // creator membership still permits deletion. SQL-only metadata deletion
    // would orphan physical objects on the local storage backend.
    if (photos.length) {
      const removed = await creator.client.storage.from('match-event-photos').remove(photos);
      if (removed.error) throw removed.error;
      expect(removed.data.map((photo) => photo.name).sort()).toEqual([...photos].sort());
      photos.length = 0;
    }
  }
  async function cleanup() {
    await closePages();
    await clearEvents();
    await sql(`do $$ begin
      lock table public.player_profiles, public.communities in share row exclusive mode;
      alter table public.community_members disable trigger community_member_guard;
      delete from public.community_members where community_id='${community}';
      delete from public.community_audit_log where community_id='${community}';
      delete from public.communities where id='${community}';
      alter table public.player_rating_event_calculations disable trigger player_rating_calculations_immutable;
      alter table public.player_rating_events disable trigger player_rating_events_immutable;
      alter table public.player_rating_initializations disable trigger player_rating_initializations_immutable;
      alter table public.player_rating_event_sources disable trigger player_rating_event_sources_immutable;
      delete from public.player_rating_event_calculations where rating_event_id in (
        select id from public.player_rating_events where user_id in (${actors.map((a) => `'${a.id}'`).join(',')}));
      delete from public.player_rating_event_sources where rating_event_id in (
        select id from public.player_rating_events where user_id in (${actors.map((a) => `'${a.id}'`).join(',')}));
      delete from public.player_rating_events where user_id in (${actors.map((a) => `'${a.id}'`).join(',')});
      delete from public.player_rating_initializations where user_id in (${actors.map((a) => `'${a.id}'`).join(',')});
      alter table public.player_rating_event_sources enable trigger player_rating_event_sources_immutable;
      alter table public.player_rating_initializations enable trigger player_rating_initializations_immutable;
      alter table public.player_rating_events enable trigger player_rating_events_immutable;
      alter table public.player_rating_event_calculations enable trigger player_rating_calculations_immutable;
      -- Add-player ledger rows reference the acting users (ON DELETE RESTRICT).
      delete from public.match_player_add_recipient_sends where operation_id in (
        select o.id from public.match_player_add_operations o
         where o.actor_id in (${actors.map((a) => `'${a.id}'`).join(',')})
            or o.target_user_id in (${actors.map((a) => `'${a.id}'`).join(',')}));
      delete from public.match_player_add_operations
       where actor_id in (${actors.map((a) => `'${a.id}'`).join(',')})
          or target_user_id in (${actors.map((a) => `'${a.id}'`).join(',')});
      delete from public.match_player_add_throttle_hits where actor_id in (${actors.map((a) => `'${a.id}'`).join(',')});
      delete from public.match_player_add_actor_windows where actor_id in (${actors.map((a) => `'${a.id}'`).join(',')});
      delete from auth.users where id in (${actors.map((a) => `'${a.id}'`).join(',')});
      alter table public.community_members enable trigger community_member_guard;
      end $$;`);
  }
  return {
    creator,
    members,
    guest,
    community,
    event,
    page,
    signedInPage,
    closePages,
    open,
    rpc,
    attempt,
    notifications,
    notice,
    cutoff,
    clearEvents,
    cleanup
  };
}

export async function organizerMenu(page: Page, item: string) {
  await page.getByRole('button', { name: en.matches.management.actions, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}
