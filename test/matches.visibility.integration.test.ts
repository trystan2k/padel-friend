import { matchRegistrationFixtureHistory } from './helpers/match-registration-fixture-history';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { assertLocalSupabaseEnvInCi, localSupabaseEnv } from './helpers/local-supabase-env';
import { matchPhotoFixture } from './helpers/match-photo-fixtures';
import { executeTrustedSql, openDedicatedSqlConnection } from './helpers/sql-transport';

const environment = localSupabaseEnv();
type Env = NonNullable<typeof environment.env>;
type Actor = { id: string; client: SupabaseClient };

async function fixtureSql(env: Env, sql: string): Promise<void> {
  void env;
  await executeTrustedSql(sql);
}

async function signUpActor(url: string, key: string, label: string): Promise<Actor> {
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const signup = await createClient(url, key, options).auth.signUp({
    email: `${label}-${crypto.randomUUID()}@test.local`,
    password: 'Password123!'
  });
  expect(signup.error).toBeNull();
  const session = signup.data.session;
  expect(session, 'local email confirmations must be disabled').not.toBeNull();
  const client = createClient(url, key, {
    ...options,
    global: { headers: { Authorization: `Bearer ${session!.access_token}` } }
  });
  return { id: signup.data.user!.id, client };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const q = (value: string) => `'${value.replaceAll("'", "''")}'`;

describe('match event visibility integration', () => {
  it('requires local Supabase in CI', () => {
    expect(() => assertLocalSupabaseEnvInCi(environment.env, process.env.CI)).not.toThrow();
  });

  it.skipIf(!environment.env)(
    'enforces direct/list visibility, invite isolation, and immutable writes for real JWT actors',
    async () => {
      const { url, key } = environment.env!;
      const anonClient = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const actor = (label: string) => signUpActor(url, key, label);
      const [
        creator,
        member,
        admin,
        pending,
        inactive,
        publicNonmember,
        invitee,
        accepted,
        stranger
      ] = await Promise.all(
        [
          'creator',
          'member',
          'admin',
          'pending',
          'inactive',
          'public_nonmember',
          'invitee',
          'accepted',
          'stranger'
        ].map(actor)
      );
      const actors: Record<string, Actor> = {
        creator: creator!,
        member: member!,
        admin: admin!,
        pending: pending!,
        inactive: inactive!,
        public_nonmember: publicNonmember!,
        invitee: invitee!,
        accepted: accepted!,
        stranger: stranger!
      };
      const publicCommunity = crypto.randomUUID();
      const privateCommunity = crypto.randomUUID();
      const events: Record<string, string> = {};
      for (const community of [publicCommunity, privateCommunity]) {
        for (const visibility of ['community_open', 'invite_only'])
          events[`${community}:${visibility}`] = crypto.randomUUID();
      }
      const eventIdFor = (fixtureKey: string): string => {
        const id = events[fixtureKey];
        if (!id) throw new Error(`Missing event fixture ${key}`);
        return id;
      };
      const matchEvents = [
        { communityId: publicCommunity, visibility: 'community_open' },
        { communityId: publicCommunity, visibility: 'invite_only' },
        { communityId: privateCommunity, visibility: 'community_open' },
        { communityId: privateCommunity, visibility: 'invite_only' }
      ].map(({ communityId, visibility }) => {
        const eventId = eventIdFor(`${communityId}:${visibility}`);
        const photo = matchPhotoFixture(communityId, eventId, creator!.id);
        return { communityId, visibility, eventId, photo };
      });
      await fixtureSql(
        environment.env!,
        `do $$ begin
      insert into public.communities(id,name,visibility,created_by) values
        (${q(publicCommunity)},'Match public fixture','public',${q(creator!.id)}),
        (${q(privateCommunity)},'Match private fixture','private',${q(creator!.id)});
      insert into public.community_members(community_id,user_id,role,status,valid_from,activated_at) values
        (${q(publicCommunity)},${q(creator!.id)},'admin','active',now()-interval '1 minute',now()-interval '1 minute'),
        (${q(publicCommunity)},${q(member!.id)},'member','active',now()-interval '1 minute',now()-interval '1 minute'),
        (${q(publicCommunity)},${q(admin!.id)},'admin','active',now()-interval '1 minute',now()-interval '1 minute'),
        (${q(publicCommunity)},${q(pending!.id)},'member','pending',now()-interval '1 minute',null),
        (${q(privateCommunity)},${q(creator!.id)},'admin','active',now()-interval '1 minute',now()-interval '1 minute'),
        (${q(privateCommunity)},${q(member!.id)},'member','active',now()-interval '1 minute',now()-interval '1 minute'),
        (${q(privateCommunity)},${q(admin!.id)},'admin','active',now()-interval '1 minute',now()-interval '1 minute'),
        (${q(privateCommunity)},${q(pending!.id)},'member','pending',now()-interval '1 minute',null);
       insert into public.community_members(community_id,user_id,role,status,valid_from,valid_until,activated_at)
         values (${q(publicCommunity)},${q(inactive!.id)},'member','inactive',now()-interval '2 minutes',now()-interval '1 minute',now()-interval '2 minutes'),
            (${q(privateCommunity)},${q(inactive!.id)},'member','inactive',now()-interval '2 minutes',now()-interval '1 minute',now()-interval '2 minutes');
        ${matchEvents.map(({ photo }) => photo.sql).join('\n')}
        insert into public.match_events(id,community_id,created_by,starts_at,timezone,event_type,visibility,team_assignment_mode,venue_name,maps_url,photo_path,registration_cutoff_at)
        select v.id,v.community_id,${q(creator!.id)},now()+interval '2 days','UTC','friendly',v.visibility,'POST_MATCH_TEAMS','Fixture court','https://maps.google.com/maps/place/test',v.photo_path,now()+interval '1 day'
        from (values ${matchEvents
          .map(
            ({ communityId, visibility, eventId, photo }) =>
              `(${q(eventId)}::uuid,${q(communityId)}::uuid,'${visibility}'::public.match_event_visibility,${q(photo.path)})`
          )
          .join(',\n          ')}) v(id,community_id,visibility,photo_path);
      insert into public.match_event_invites(match_event_id,invitee_user_id,invited_by)
         values (${q(eventIdFor(`${publicCommunity}:invite_only`))},${q(invitee!.id)},${q(creator!.id)}),
           (${q(eventIdFor(`${privateCommunity}:invite_only`))},${q(invitee!.id)},${q(creator!.id)});
        insert into public.match_event_registrations(match_event_id,user_id,accepted_at,accepted_order,participation_status,registration_source)
            values (${q(eventIdFor(`${publicCommunity}:invite_only`))},${q(accepted!.id)},now(),2,'reserve','member');
       ${matchRegistrationFixtureHistory(Object.values(events))}
     end $$;`
      );

      const allowed: Record<string, Set<string>> = {
        creator: new Set(Object.values(events)),
        member: new Set([
          eventIdFor(`${publicCommunity}:community_open`),
          eventIdFor(`${privateCommunity}:community_open`)
        ]),
        admin: new Set(Object.values(events)),
        pending: new Set([eventIdFor(`${publicCommunity}:community_open`)]),
        inactive: new Set([eventIdFor(`${publicCommunity}:community_open`)]),
        public_nonmember: new Set([eventIdFor(`${publicCommunity}:community_open`)]),
        invitee: new Set([
          eventIdFor(`${publicCommunity}:community_open`),
          eventIdFor(`${publicCommunity}:invite_only`),
          eventIdFor(`${privateCommunity}:invite_only`)
        ]),
        accepted: new Set([
          eventIdFor(`${publicCommunity}:community_open`),
          eventIdFor(`${publicCommunity}:invite_only`)
        ]),
        stranger: new Set([eventIdFor(`${publicCommunity}:community_open`)])
      };
      const acceptedRegistration = await actors
        .accepted!.client.from('match_event_registrations')
        .select('match_event_id')
        .eq('match_event_id', eventIdFor(`${publicCommunity}:invite_only`));
      expect(acceptedRegistration.data).toHaveLength(1);
      for (const [name, actorInfo] of Object.entries(actors)) {
        // Keep unrelated public events from exhausting PostgREST's response row limit.
        const listed = await actorInfo.client
          .from('match_events')
          .select('id')
          .in('id', Object.values(events));
        expect(listed.error, `${name} fixture list select`).toBeNull();
        const listIds = new Set((listed.data ?? []).map((row) => row.id));
        for (const event of Object.values(events)) {
          const direct = await actorInfo.client.from('match_events').select('id').eq('id', event);
          const helper = await actorInfo.client.rpc('can_read_match_event', { p_event_id: event });
          expect(direct.error, `${name} direct select`).toBeNull();
          expect(
            (direct.data?.length ?? 0) === 1,
            `${name} direct ${event}; expected ${allowed[name]!.has(event)}, helper=${helper.data}, rpcError=${helper.error?.message}`
          ).toBe(allowed[name]!.has(event));
          expect(listIds.has(event), `${name} list ${event}`).toBe(allowed[name]!.has(event));
          expect(helper.error).toBeNull();
          expect(helper.data).toBe(allowed[name]!.has(event));
        }
      }
      for (const name of ['stranger', 'member', 'pending', 'inactive', 'public_nonmember']) {
        const foreign =
          await actors[name]!.client.from('match_event_invites').select('match_event_id');
        expect(foreign.error).toBeNull();
        expect(foreign.data).toHaveLength(0);
      }
      for (const name of ['creator', 'admin']) {
        const visible =
          await actors[name]!.client.from('match_event_invites').select('match_event_id');
        expect(visible.data?.length).toBe(2);
      }
      const inviteeRows = await actors
        .invitee!.client.from('match_event_invites')
        .select('match_event_id');
      expect(inviteeRows.data?.length).toBe(2);
      const anonHelper = await anonClient.rpc('can_read_match_event', {
        p_event_id: eventIdFor(`${publicCommunity}:community_open`)
      });
      expect(anonHelper.error).not.toBeNull();
      const anonSelect = await anonClient.from('match_events').select('id');
      expect(anonSelect.error).not.toBeNull();
      for (const actorInfo of Object.values(actors)) {
        for (const table of [
          'match_events',
          'match_event_registrations',
          'match_event_invites'
        ] as const) {
          expect(
            (await actorInfo.client.from(table).insert({ id: crypto.randomUUID() })).error
          ).not.toBeNull();
          expect(
            (await actorInfo.client.from(table).update({ id: crypto.randomUUID() })).error
          ).not.toBeNull();
          expect((await actorInfo.client.from(table).delete()).error).not.toBeNull();
        }
      }
    },
    60000
  );

  it.skipIf(!environment.env)(
    'returns the saved venue address only while the venue matches, and changes nothing else',
    async () => {
      const { url, key } = environment.env!;
      const [organizer, member, admin, nonmember, invitee] = await Promise.all(
        ['organizer', 'member', 'admin', 'nonmember', 'invitee'].map((label) =>
          signUpActor(url, key, `venue_${label}`)
        )
      );
      const publicCommunity = crypto.randomUUID();
      const privateCommunity = crypto.randomUUID();
      const mapsUrl = 'https://maps.google.com/maps/place/venue';
      const multiline = 'Calle Mayor 1\nPortal B\n28013 Madrid';
      const long = 'a'.repeat(300);
      const fixture = (
        name: string,
        address: string | null,
        expected: string | null,
        community = publicCommunity
      ) => {
        const event = crypto.randomUUID();
        const venue = crypto.randomUUID();
        const photo = matchPhotoFixture(community, event, organizer!.id);
        return { name, address, expected, community, event, venue, photo };
      };
      const cases = {
        multiline: fixture('multiline', multiline, multiline),
        long: fixture('long', long, long),
        noAddress: fixture('noAddress', null, null),
        renamed: fixture('renamed', 'Renamed street', null),
        moved: fixture('moved', 'Moved street', null),
        archived: fixture('archived', 'Archived street', 'Archived street'),
        oneOff: fixture('oneOff', 'Unused street', null),
        editedToOneOff: fixture('editedToOneOff', 'Former street', null),
        privateInvite: fixture(
          'privateInvite',
          'Private street',
          'Private street',
          privateCommunity
        )
      };
      const all = Object.values(cases);
      const membership = (community: string, id: string, role: string) =>
        `(${q(community)},${q(id)},'${role}','active',now()-interval '1 minute',now()-interval '1 minute')`;

      await fixtureSql(
        environment.env!,
        `do $$ begin
        insert into public.communities(id,name,visibility,created_by) values
          (${q(publicCommunity)},'Venue public fixture','public',${q(organizer!.id)}),
          (${q(privateCommunity)},'Venue private fixture','private',${q(organizer!.id)});
        insert into public.community_members(community_id,user_id,role,status,valid_from,activated_at) values
          ${[
            membership(publicCommunity, organizer!.id, 'admin'),
            membership(publicCommunity, member!.id, 'member'),
            membership(publicCommunity, admin!.id, 'admin'),
            membership(privateCommunity, organizer!.id, 'admin'),
            membership(privateCommunity, admin!.id, 'admin')
          ].join(',')};
        insert into public.community_venues(id,community_id,name,address,maps_url,created_by) values
          ${all
            .map(({ venue, community, name, address }) => {
              const street = address === null ? 'null' : q(address);
              return `(${q(venue)},${q(community)},${q(name)},${street},${q(mapsUrl)},${q(organizer!.id)})`;
            })
            .join(',')};
        ${all.map(({ photo }) => photo.sql).join('\n')}
        insert into public.match_events(id,community_id,created_by,starts_at,timezone,event_type,visibility,team_assignment_mode,venue_name,maps_url,saved_venue_id,photo_path,registration_cutoff_at) values
          ${all
            .map(({ name, event, venue, community, photo }) => {
              const visibility = name === 'privateInvite' ? 'invite_only' : 'community_open';
              const savedVenue = name === 'oneOff' ? 'null' : q(venue);
              return `(${q(event)},${q(community)},${q(organizer!.id)},now()+interval '2 days','UTC','friendly','${visibility}','POST_MATCH_TEAMS',${q(name)},${q(mapsUrl)},${savedVenue},${q(photo.path)},now()+interval '1 day')`;
            })
            .join(',')};
        insert into public.match_event_invites(match_event_id,invitee_user_id,invited_by)
          values (${q(cases.privateInvite.event)},${q(invitee!.id)},${q(organizer!.id)});
        ${matchRegistrationFixtureHistory(all.map(({ event }) => event))}
        update public.community_venues set name='New name' where id=${q(cases.renamed.venue)};
        update public.community_venues set maps_url='https://maps.google.com/maps/place/other' where id=${q(cases.moved.venue)};
        update public.community_venues set archived_at=now() where id=${q(cases.archived.venue)};
        alter table public.match_events disable trigger match_event_immutable;
        update public.match_events set saved_venue_id=null where id=${q(cases.editedToOneOff.event)};
        alter table public.match_events enable trigger match_event_immutable;
      end $$;`
      );

      const addresses: Record<string, unknown> = {};
      for (const { name, event } of all) {
        const read = await organizer!.client.rpc('get_match_event', { p_event_id: event });
        expect(read.error).toBeNull();
        expect(read.data).not.toHaveProperty('saved_venue_id');
        addresses[name] = isRecord(read.data) ? read.data['venue_address'] : undefined;
      }
      expect(addresses).toEqual(
        Object.fromEntries(all.map(({ name, expected }) => [name, expected]))
      );

      // Compare with the definition without the appended key, inside a rolled back transaction.
      const callers = { organizer, member, admin, nonmember, invitee };
      const compared = [cases.multiline, cases.privateInvite];
      const connection = await openDedicatedSqlConnection();
      try {
        const readAll = async () => {
          const results: Record<string, Record<string, unknown> | null> = {};
          await connection.query('set local role authenticated');
          for (const [caller, info] of Object.entries(callers)) {
            await connection.query(
              `select set_config('request.jwt.claims', '{"sub":"${info!.id}","role":"authenticated"}', true)`
            );
            for (const { name, event } of compared) {
              const read = await connection.query(
                `select public.get_match_event(${q(event)}) as event`
              );
              const value = read.rows[0]!['event'];
              results[`${caller}:${name}`] = isRecord(value) ? value : null;
            }
          }
          await connection.query('reset role');
          return results;
        };
        await connection.query('begin');
        const current = await readAll();
        const definition = await connection.query(
          `select pg_get_functiondef('public.get_match_event(uuid)'::regprocedure) as d`
        );
        const live = String(definition.rows[0]!['d']);
        const previous = live.replace(
          / \|\| pg_catalog\.jsonb_build_object\('venue_address'.*$/m,
          ''
        );
        expect(previous).not.toContain('venue_address');
        await connection.query(previous);
        const before = await readAll();

        const unreadable = Object.keys(before).filter((label) => before[label] === null);
        expect(unreadable).toEqual(['member:privateInvite', 'nonmember:privateInvite']);
        expect(current).toEqual(
          Object.fromEntries(
            Object.entries(before).map(([label, event]) => {
              const found = compared.find(({ name }) => label.endsWith(`:${name}`));
              return [label, event && { ...event, venue_address: found!.expected }];
            })
          )
        );
      } finally {
        await connection.query('rollback').catch(() => undefined);
        await connection.close();
      }

      const anonymous = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const denied = await anonymous.rpc('get_match_event', { p_event_id: cases.multiline.event });
      expect(denied.error).not.toBeNull();
      expect(denied.data).toBeNull();
      const hidden = await nonmember!.client.rpc('get_match_event', {
        p_event_id: cases.privateInvite.event
      });
      expect(hidden.error).toBeNull();
      expect(hidden.data).toBeNull();
    },
    60000
  );
});
