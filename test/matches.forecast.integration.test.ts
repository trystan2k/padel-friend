import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../src/lib/supabase/database.types';
import { decodeMatchRpcDetail } from '../src/features/matches/match-decoders';
import {
  forecastPlace,
  ownGroup,
  rosterGroups,
  signUpClosed
} from '../src/features/matches/match-detail-model';
import { parseMatchRoster } from '../src/features/matches/match-registration-model';
import { matchPhotoFixture } from './helpers/match-photo-fixtures';
import { assertLocalSupabaseEnvInCi, localSupabaseEnv } from './helpers/local-supabase-env';
import { asRecord, fixtureSql } from './helpers/match-registration-sql';

vi.setConfig({ testTimeout: 240000, hookTimeout: 120000 });

const environment = localSupabaseEnv();

type Actor = { id: string; client: SupabaseClient<Database> };

async function signUp(url: string, key: string): Promise<Actor> {
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const signup = await createClient(url, key, options).auth.signUp({
    email: `paf294-forecast-${crypto.randomUUID()}@test.local`,
    password: 'Password123!'
  });
  expect(signup.error).toBeNull();
  return {
    id: signup.data.user!.id,
    client: createClient<Database>(url, key, {
      ...options,
      global: { headers: { Authorization: `Bearer ${signup.data.session!.access_token}` } }
    })
  };
}

describe('match forecast integration', () => {
  it('requires local Supabase in CI', () => {
    expect(() => assertLocalSupabaseEnvInCi(environment.env, process.env.CI)).not.toThrow();
  });

  it.skipIf(!environment.env)('forecasts the place the server then gives', async () => {
    const { url, key } = environment.env!;
    const [creator, ...members] = await Promise.all(
      Array.from({ length: 10 }, () => signUp(url, key))
    );
    const community = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    const photo = matchPhotoFixture(community, eventId, creator!.id);
    const memberRows = [creator!, ...members]
      .map(
        (actor, index) =>
          `('${community}','${actor.id}','${index === 0 ? 'admin' : 'member'}','active',now()-interval '1 minute',now()-interval '1 minute')`
      )
      .join(',');
    // The creator takes place 1; a maximum of 10 gives two groups and a queue of two.
    await fixtureSql(
      `do $$ begin
        insert into public.communities(id,name,visibility,created_by)
          values ('${community}','Forecast fixture','public','${creator!.id}');
        insert into public.community_members(community_id,user_id,role,status,valid_from,activated_at)
          values ${memberRows};
        ${photo.sql}
        insert into public.match_events(
          id,community_id,created_by,starts_at,timezone,event_type,visibility,team_assignment_mode,
          venue_name,maps_url,photo_path,restriction_enabled,min_level,max_level,maximum_registrations,registration_cutoff_at)
          values ('${eventId}','${community}','${creator!.id}',now() + interval '10 days','UTC','friendly',
            'community_open','POST_MATCH_TEAMS','Forecast court','https://maps.google.com/maps/place/forecast',
            '${photo.path}',false,null,null,10,now() + interval '7 days');
      end $$;`
    );

    const readEvent = async (actor: Actor) => {
      const read = await actor.client.rpc('get_match_event', { p_event_id: eventId });
      expect(read.error).toBeNull();
      return decodeMatchRpcDetail(read.data);
    };
    /** Joins and returns the place the server's roster gives. */
    const join = async (actor: Actor) => {
      const joined = await actor.client.rpc('submit_match_registration', {
        p_match_event_id: eventId
      });
      expect(joined.error).toBeNull();
      const list = await actor.client.rpc('list_match_event_registrations', {
        p_match_event_id: eventId
      });
      expect(list.error).toBeNull();
      const order = Number(asRecord(joined.data)['accepted_order']);
      const event = await readEvent(actor);
      const groups = rosterGroups({
        roster: parseMatchRoster(list.data)!,
        accepted: event.accepted_count,
        maximum: event.maximum_registrations,
        closed: signUpClosed(event)
      });
      const group = ownGroup(groups, order);
      return group
        ? { kind: 'group', group: group.number }
        : {
            kind: 'reserve',
            position: groups.queue.find((entry) => entry.accepted_order === order)?.reserve_position
          };
    };

    const forecasts: unknown[] = [];
    const places: unknown[] = [];
    for (const member of members) {
      forecasts.push(forecastPlace(await readEvent(member)));
      places.push(await join(member));
    }

    expect(forecasts).toEqual(places);
    expect(places).toEqual([
      ...[1, 1, 1].map((group) => ({ kind: 'group', group })),
      ...[2, 2, 2, 2].map((group) => ({ kind: 'group', group })),
      { kind: 'reserve', position: 1 },
      { kind: 'reserve', position: 2 }
    ]);
    expect(forecastPlace(await readEvent(creator!))).toBeNull();
  });
});
