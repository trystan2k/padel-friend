import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import { SAMPLE_EMAILS } from '../scripts/preview-database.mjs';
import { requireTestEnv } from '../scripts/test-stack-env.mjs';

// The preview sample data goes through the app's RPCs, so a migration can break it. It runs inside
// one rolled-back transaction: nothing is left behind.
describe('preview sample seed', () => {
  it('builds profiles, a community, a venue and matches for the sample accounts', async () => {
    const client = new Client({ connectionString: requireTestEnv().INTEGRATION_SUPABASE_DB_URL });
    await client.connect();
    try {
      await client.query('begin');
      for (const email of SAMPLE_EMAILS)
        await client.query(
          `insert into auth.users (id, aud, role, email, email_confirmed_at)
             values (gen_random_uuid(), 'authenticated', 'authenticated', $1, now())`,
          [email]
        );
      await client.query(readFileSync('supabase/preview-seed.sql', 'utf8'));
      const { rows } = await client.query(
        `with players as (select id from auth.users where email = any($1)),
              club as (select id from public.communities where created_by in (select id from players))
         select
           (select count(*)::int from public.player_profiles where user_id in (select id from players)) as profiles,
           (select count(*)::int from public.community_members where community_id in (select id from club) and status = 'active') as members,
           (select count(*)::int from public.community_venues where community_id in (select id from club)) as venues,
           (select count(*)::int from public.match_events where community_id in (select id from club)) as matches,
           (select tgenabled::text from pg_trigger where tgname = 'lock_match_photo_publication') as photo_check`,
        [SAMPLE_EMAILS]
      );
      expect(rows[0]).toEqual({ profiles: 4, members: 4, venues: 1, matches: 2, photo_check: 'O' });
    } finally {
      await client.query('rollback');
      await client.end();
    }
  });
});
