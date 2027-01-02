import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import {
  createMatchFixtureCleanupRegistry,
  registerMatchActorFixtureRows,
  registerMatchCommunityFixtureRows,
  registerMatchEventFixtureRows
} from './helpers/match-registration-sql';
import { readHome } from '../src/features/home/home.server';
import { eraseAccount } from './helpers/account-erasure-fixtures';
import {
  createMatchManagementFixtures,
  type ManagementActor
} from './helpers/match-management-fixtures';
import type { Database } from '../src/lib/supabase/database.types';
import { matchPhotoFixture } from './helpers/match-photo-fixtures';
import { executeTrustedSql } from './helpers/sql-transport';
import { assertLocalSupabaseEnvInCi, localSupabaseEnv } from './helpers/local-supabase-env';

const environment = localSupabaseEnv();
type Actor = { id: string; client: SupabaseClient<Database>; name: string };
type HomeClient = Parameters<typeof readHome>[0];
const cleanupRegistry = createMatchFixtureCleanupRegistry('home-reads');
afterAll(() => cleanupRegistry.cleanup());

async function actor(label: string, displayName: string): Promise<Actor> {
  const { url, key } = environment.env!;
  const email = `${label}-${crypto.randomUUID()}@test.local`;
  registerMatchActorFixtureRows(cleanupRegistry, { email });
  const signup = await createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  }).auth.signUp({ email, password: 'Password123!' });
  expect(signup.error).toBeNull();
  expect(signup.data.session, 'local email confirmations must be disabled').not.toBeNull();
  registerMatchActorFixtureRows(cleanupRegistry, { id: signup.data.user!.id });
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${signup.data.session!.access_token}` } }
  });
  expect(
    (
      await client.rpc('onboard_player', {
        p_display_name: displayName,
        p_preferred_side: 'EITHER',
        p_initial_level: 3.2
      })
    ).error
  ).toBeNull();
  return { id: signup.data.user!.id, client, name: displayName };
}

/** Fails one named RPC while every other call reaches the real, RLS-protected client. */
function failing(client: SupabaseClient<Database>, ...names: string[]): SupabaseClient<Database> {
  return new Proxy(client, {
    get(target, property) {
      const value = Reflect.get(target, property);
      if (property === 'rpc')
        return (name: string, args?: Record<string, unknown>) =>
          names.includes(name)
            ? Promise.resolve({ data: null, error: { message: 'injected failure', code: 'XX000' } })
            : Reflect.apply(value, target, [name, args]);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
}

const q = (value: string) => `'${value.replaceAll("'", "''")}'`;
const home = (who: Actor, communityId: string | null, client: HomeClient = who.client) =>
  readHome(client, who.id, { community_id: communityId });

describe('home reads integration', () => {
  it('requires local Supabase in CI', () => {
    expect(() => assertLocalSupabaseEnvInCi(environment.env, process.env.CI)).not.toThrow();
  });

  it.skipIf(!environment.env)(
    'scopes Home to the caller memberships, orders the nearest match by instant and isolates failures',
    async () => {
      const token = crypto.randomUUID().replaceAll('-', '').slice(0, 8);
      const [creator, member, adminOnly, outsider] = await Promise.all([
        actor('home-creator', 'Home Creator'),
        actor('home-member', 'Home Member'),
        actor('home-admin', 'Home Admin'),
        actor('home-outsider', 'Home Outsider')
      ]);
      const alpha = crypto.randomUUID();
      const beta = crypto.randomUUID();
      registerMatchCommunityFixtureRows(cleanupRegistry, alpha);
      registerMatchCommunityFixtureRows(cleanupRegistry, beta);
      const names = { alpha: `Home Alpha ${token}`, beta: `Home Beta ${token}` };
      const tieBase = crypto.randomUUID().slice(0, -2);
      const ids = {
        // Local wall clocks disagree with instant order: Kiritimati is UTC+14, Sao Paulo UTC-3.
        kiritimati: crypto.randomUUID(),
        saoPaulo: crypto.randomUUID(),
        cancelled: crypto.randomUUID(),
        past: crypto.randomUUID(),
        // Exact instant tie in the second community: the lower id wins.
        tieHigh: `${tieBase}f2`,
        tieLow: `${tieBase}f1`
      };
      const event = (
        key: keyof typeof ids,
        communityId: string,
        startsAt: string,
        timezone: string,
        venue: string,
        extra = ''
      ) => {
        const photo = matchPhotoFixture(communityId, ids[key], creator.id);
        registerMatchEventFixtureRows(cleanupRegistry, ids[key], photo.path);
        return `${photo.sql}
          insert into public.match_events(id,community_id,created_by,starts_at,timezone,event_type,visibility,team_assignment_mode,venue_name,maps_url,photo_path,registration_cutoff_at${extra ? ',status,cancelled_at,cancelled_by,cancel_reason' : ''})
          values (${q(ids[key])},${q(communityId)},${q(creator.id)},${startsAt},${q(timezone)},'friendly','community_open','POST_MATCH_TEAMS',${q(venue)},'https://maps.google.com/maps/place/home',${q(photo.path)},${startsAt === "now()-interval '1 hour'" ? "now()-interval '3 hours'" : "now()+interval '30 minutes'"}${extra});`;
      };
      await executeTrustedSql(`do $home$ begin
        insert into public.communities(id,name,visibility,created_by,settings) values
          (${q(alpha)},${q(names.alpha)},'private',${q(creator.id)},'{}'::jsonb),
          (${q(beta)},${q(names.beta)},'private',${q(creator.id)},'{}'::jsonb);
        insert into public.community_members(community_id,user_id,role,status,valid_from,activated_at) values
          (${q(alpha)},${q(creator.id)},'admin','active',now()-interval '1 minute',now()-interval '1 minute'),
          (${q(beta)},${q(creator.id)},'admin','active',now()-interval '1 minute',now()-interval '1 minute'),
          (${q(alpha)},${q(member.id)},'member','active',now()-interval '1 minute',now()-interval '1 minute'),
          (${q(beta)},${q(member.id)},'member','active',now()-interval '1 minute',now()-interval '1 minute'),
          (${q(alpha)},${q(adminOnly.id)},'admin','active',now()-interval '1 minute',now()-interval '1 minute');
        ${event('kiritimati', alpha, "now()+interval '3 hours'", 'Pacific/Kiritimati', 'Kiritimati court')}
        ${event('saoPaulo', alpha, "now()+interval '5 hours'", 'America/Sao_Paulo', 'Sao Paulo court')}
        alter table public.match_events disable trigger match_event_creator_registration;
        ${event('cancelled', alpha, "now()+interval '1 hour'", 'UTC', 'Cancelled court', `,'cancelled',now(),${q(creator.id)},'Rain'`)}
        alter table public.match_events enable trigger match_event_creator_registration;
        ${event('tieHigh', beta, "now()+interval '1 day'", 'UTC', 'Tie high court')}
        ${event('tieLow', beta, "now()+interval '1 day'", 'UTC', 'Tie low court')}
        alter table public.match_events disable trigger match_event_creator_registration;
        ${event('past', alpha, "now()-interval '1 hour'", 'UTC', 'Past court')}
        alter table public.match_events enable trigger match_event_creator_registration;
        insert into public.match_event_invites(match_event_id,invitee_user_id,invited_by,created_at)
        select id,${q(member.id)},${q(creator.id)},now() from public.match_events
         where community_id in (${q(alpha)},${q(beta)});
      end $home$;`);

      // Default membership is deterministic (name order); nearest is by instant, not local clock.
      const first = await home(member, null);
      expect(first.communities).toMatchObject({ status: 'ok' });
      expect(
        first.communities.status === 'ok' && first.communities.value.map(({ name }) => name)
      ).toEqual([names.alpha, names.beta]);
      // The switcher rows follow the same order, from the new function.
      expect(first.my_communities?.map(({ id, relation }) => [id, relation])).toEqual([
        [alpha, 'member'],
        [beta, 'member']
      ]);
      expect(first.selection).toEqual({ selectedId: alpha, requestedUnavailable: false });
      expect(first.matches).toMatchObject({
        status: 'ok',
        value: { next: { event_id: ids.kiritimati, venue_name: 'Kiritimati court' } }
      });
      expect(typeof first.unread).toBe('number');

      // Selecting the second community re-scopes every section and never mixes in the first.
      const second = await home(member, beta);
      expect(second.selection.selectedId).toBe(beta);
      expect(second.matches).toMatchObject({
        status: 'ok',
        value: { next: { event_id: ids.tieLow } }
      });
      expect(JSON.stringify(second.matches)).not.toContain(ids.kiritimati);
      expect(JSON.stringify(second.matches)).not.toContain(ids.cancelled);
      expect(JSON.stringify(first.matches)).not.toContain(ids.past);
      expect(
        JSON.stringify(first.matches.status === 'ok' ? first.matches.value.next : null)
      ).not.toContain(ids.cancelled);

      // Admin of only one community: the other is neither selectable nor leaked.
      const admin = await home(adminOnly, beta);
      expect(admin.selection).toEqual({ selectedId: alpha, requestedUnavailable: true });
      expect(JSON.stringify(admin)).not.toContain(names.beta);
      expect(JSON.stringify(admin)).not.toContain(ids.tieLow);

      // Zero memberships: discovery state, no private names, community sections unavailable.
      const none = await home(outsider, alpha);
      expect(none.communities).toEqual({ status: 'empty' });
      expect(none.selection).toEqual({ selectedId: null, requestedUnavailable: true });
      expect(none.matches).toEqual({ status: 'unavailable' });
      expect(none.actions).toEqual({ status: 'unavailable' });
      expect(none.ranking).toEqual({ status: 'unavailable' });
      for (const secret of [names.alpha, names.beta, ids.kiritimati, ids.tieLow])
        expect(JSON.stringify(none)).not.toContain(secret);

      // An optional read failure stays an explicit error beside sections that still load.
      const partial = await home(member, alpha, failing(member.client, 'list_leagues'));
      expect(partial.ranking).toMatchObject({
        status: 'ok',
        value: { league: { status: 'error' } }
      });
      expect(partial.matches.status).toBe('ok');

      // An unread-count failure is unknown, never zero, and never fails the page.
      const unknown = await home(
        member,
        alpha,
        failing(member.client, 'count_my_unread_notifications')
      );
      expect(unknown.unread).toBeNull();
      expect(unknown.matches.status).toBe('ok');
    },
    120_000
  );

  it.skipIf(!environment.env)(
    'gives each role its own line-up and open places, without any other player id',
    async () => {
      const kit = await createMatchManagementFixtures(environment.env!);
      let foreign: typeof kit | undefined;
      try {
        const { creator, communityId } = kit;
        const players: ManagementActor[] = [];
        for (let index = 0; index < 3; index += 1) players.push(await kit.member());
        const reserve = await kit.member();
        const invited = await kit.member();
        const newcomer = await kit.member();
        foreign = await createMatchManagementFixtures(environment.env!);
        const everyone = [creator, ...players, reserve, invited, newcomer, foreign.creator];
        for (const [index, person] of everyone.entries())
          expect(
            (
              await person.client.rpc('onboard_player', {
                p_display_name: `Line Up ${index}`,
                p_preferred_side: 'EITHER',
                p_initial_level: 3.2
              })
            ).error
          ).toBeNull();
        // The creator registers on publication, so the three players complete the first group.
        const match = await kit.event({ accepted: [...players, reserve], invites: [invited] });
        const restricted = await kit.event({ restricted: true });
        const inviteOnly = await kit.event({ inviteOnly: true });
        const read = async (who: ManagementActor) => {
          const data = await readHome(who.client, who.id, { community_id: communityId });
          const payload = JSON.stringify(data);
          const leaked = everyone.filter(({ id }) => id !== who.id && payload.includes(id));
          expect(leaked).toEqual([]);
          return data;
        };
        const nextOf = async (who: ManagementActor) => {
          const data = await read(who);
          expect(data.places).toEqual({ status: 'unavailable' });
          expect(data.timezone).toBe('Europe/Madrid');
          return data.matches.status === 'ok' ? data.matches.value.next : null;
        };

        // An organizer who plays has the badge `creator` and still gets the group.
        for (const player of [creator, players[0]!]) {
          const next = await nextOf(player);
          expect(next).toMatchObject({
            event_id: match.id,
            accepted_count: 5,
            reserve_count: 1,
            group_count: 1,
            line_up: { status: 'playing', group: 1 }
          });
          const lineUp = next!.line_up;
          expect(lineUp.status === 'playing' && lineUp.players).toHaveLength(4);
          expect(
            lineUp.status === 'playing' &&
              lineUp.players.filter(({ is_self }) => is_self).map((p) => p.display_name)
          ).toEqual([`Line Up ${everyone.indexOf(player)}`]);
        }
        expect((await nextOf(reserve))!.line_up).toEqual({ status: 'reserve', position: 1 });
        expect((await nextOf(invited))!.line_up).toEqual({ status: 'not_registered' });

        // No part in any match: one is joinable; restricted and invite-only ones are not listed.
        const open = await read(newcomer);
        expect(open.places).toMatchObject({
          status: 'ok',
          value: [{ event_id: match.id, seats: { kind: 'more_to_play', count: 3 } }]
        });
        for (const hidden of [restricted.id, inviteOnly.id])
          expect(JSON.stringify(open.places)).not.toContain(hidden);
        expect(open.member_count).toBeNull();
        expect(open.open_matches).toEqual({ count: 1, exact: true });

        // A member of another community gets nothing from this one.
        const outsider = await read(foreign.creator);
        expect(outsider.selection.requestedUnavailable).toBe(true);
        for (const secret of [match.id, 'Line Up 0'])
          expect(JSON.stringify(outsider)).not.toContain(secret);

        // With no open match left, the public community's member count is read.
        await kit.setCutoff(match.id, "now()-interval '1 minute'");
        const none = await read(newcomer);
        expect(none.places).toEqual({ status: 'empty' });
        expect(none.member_count).toBe(7);
        // Past the cutoff the reserve is not queued any more.
        expect((await nextOf(reserve))!.line_up).toEqual({ status: 'not_playing' });

        // A player without a profile is listed without a name.
        await executeTrustedSql(
          `delete from public.player_profiles where user_id=${q(players[1]!.id)};`
        );
        const named = await nextOf(players[0]!);
        expect(
          named!.line_up.status === 'playing' &&
            named!.line_up.players.map(({ display_name }) => display_name)
        ).toEqual(['Line Up 0', 'Line Up 1', null, 'Line Up 3']);

        // Erasure ends future participation: the erased player leaves the group entirely.
        await eraseAccount(players[2]!.id);
        const after = await nextOf(players[0]!);
        expect(JSON.stringify(after)).not.toContain('Line Up 3');
        expect(after!.line_up).toMatchObject({ status: 'playing', group: 1 });
      } finally {
        await foreign?.cleanup();
        await kit.cleanup();
      }
    },
    240_000
  );
});
