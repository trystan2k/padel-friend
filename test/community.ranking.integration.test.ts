import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decodeCommunityRanking,
  type CommunityRanking,
  type CommunityRankingRow
} from '../src/features/community/community-ranking';
import { skillRankOf } from '../src/features/home/home-model';
import { decodePlayerRankHistory } from '../src/features/statistics/statistics-player.server';
import { eraseAccount } from './helpers/account-erasure-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import type { ManagementActor } from './helpers/match-management-fixtures';
import { asRecord, fixtureSql, sqlRows } from './helpers/match-registration-sql';
import {
  insertFixtureCommunity,
  signUpFixtureActor,
  sqlText
} from './helpers/provisional-player-fixtures';
import {
  createRankedResultFixtures,
  playedAt,
  setMembershipHistory,
  type RankedResultKit
} from './helpers/ranked-result-fixtures';
import { communityMemberGuard, withTriggersDisabled } from './helpers/trigger-state-sql';

const environment = localSupabaseEnv();
const T = sqlText;
const since = () => new Date(Date.now() - 86_400_000).toISOString();

/** PAF-331: the full member ranking of a community by level. */
describe.skipIf(!environment.env)('community skill ranking', { timeout: 600_000 }, () => {
  let kit: RankedResultKit;
  let unrated: ManagementActor;
  const extraCommunities: string[] = [];

  beforeAll(async () => {
    kit = await createRankedResultFixtures(environment.env!, {
      levels: [4.0, 4.0, 4.1, 4.1, 3.0, 3.0, 3.0, 3.0]
    });
    // A member without a player profile or level.
    unrated = await kit.member();
  });

  afterAll(async () => {
    if (!kit) return;
    const players = kit.players.map((player) => T(player.id)).join(',');
    const communities = [kit.communityId, ...extraCommunities].map(T).join(',');
    await fixtureSql(
      `delete from public.statistics_rank_dirty where community_id in (${communities});
       delete from public.statistics_league_positions where community_id in (${communities});
       delete from public.statistics_scope_summaries where subject_players && array[${players}]::uuid[] or subject_a in (${communities});
       delete from public.statistics_daily_buckets where subject_players && array[${players}]::uuid[] or subject_a in (${communities});`
    );
    for (const community of extraCommunities)
      await withTriggersDisabled(
        [communityMemberGuard],
        `delete from public.community_members where community_id = ${T(community)}
           and user_id in (${players});`
      );
    await kit.cleanup();
  });

  const id = (index: number) => kit.players[index]!.id;
  const indexOf = (row: CommunityRankingRow | null) =>
    row === null ? null : kit.players.findIndex((player) => player.id === row.player_id);

  async function page(
    actor: ManagementActor,
    args: { limit?: number; cursor?: CommunityRanking['next_cursor']; community?: string } = {}
  ) {
    const result = await actor.client.rpc('get_community_skill_ranking', {
      p_community_id: args.community ?? kit.communityId,
      p_after_level: args.cursor?.level,
      p_after_id: args.cursor?.player_id,
      p_limit: args.limit
    });
    expect(result.error).toBeNull();
    return decodeCommunityRanking(result.data);
  }
  const viewer = (index: number) => page(kit.players[index]!);

  async function allEntries(limit: number) {
    const entries: CommunityRankingRow[] = [];
    let cursor: CommunityRanking['next_cursor'] = null;
    do {
      const result: CommunityRanking = await page(kit.players[0]!, { limit, cursor });
      entries.push(...result.entries);
      cursor = result.next_cursor;
    } while (cursor);
    return entries;
  }

  async function profileLevel(index: number) {
    const result = await kit.players[index]!.client.rpc('get_my_rating_summary');
    expect(result.error).toBeNull();
    return Number(asRecord(asRecord(result.data)['summary'])['display_level']);
  }

  /** The list against what Home and statistics derive from the stored history. */
  async function expectHistoryAgrees(entries: CommunityRankingRow[]) {
    for (const entry of entries) {
      const index = indexOf(entry)!;
      const actor = kit.players[index]!;
      const history = await actor.client.rpc('get_player_statistics_rank_history', {
        p_player_id: actor.id,
        p_community_id: kit.communityId
      });
      expect(history.error).toBeNull();
      const home = skillRankOf(decodePlayerRankHistory(history.data).transitions)!;
      expect(home.position).toBe(entry.position);
      const movement = home.movement;
      const places =
        movement?.state === 'up'
          ? movement.places
          : movement?.state === 'down'
            ? -movement.places
            : movement?.state === 'same'
              ? 0
              : null;
      expect(entry.movement).toBe(places);
      const statistics = await actor.client.rpc('get_player_statistics', {
        p_player_id: actor.id,
        p_community_id: kit.communityId
      });
      expect(statistics.error).toBeNull();
      expect(asRecord(asRecord(statistics.data)['rating'])['communitySkillRank']).toMatchObject({
        state: 'ready',
        value: { position: entry.position }
      });
      expect(entry.level).toBe(await profileLevel(index));
    }
  }

  async function confirmWin(secondsAgo: number) {
    const submitted = await kit.submit(await kit.event(), playedAt(secondsAgo).played);
    expect(submitted.error).toBeNull();
    const approved = await kit.approve(String(asRecord(submitted.data)['proposal_id']));
    expect(approved.error).toBeNull();
  }

  it('lists every ranked member once, sharing places across pages', async () => {
    const entries = await allEntries(3);
    expect(entries.map((entry) => entry.position)).toEqual([1, 1, 3, 3, 5, 5, 5, 5]);
    expect(entries.map((entry) => entry.level)).toEqual([4.1, 4.1, 4, 4, 3, 3, 3, 3]);
    expect(new Set(entries.map((entry) => entry.player_id)).size).toBe(8);
    expect(entries).toEqual((await viewer(0)).entries);
    for (const group of [entries.slice(0, 2), entries.slice(4)])
      expect(group.map((entry) => entry.player_id)).toEqual(
        group.map((entry) => entry.player_id).sort()
      );
    expect(entries.every((entry) => entry.provisional && entry.competitive_matches === 0)).toBe(
      true
    );
    expect(entries.find((entry) => entry.player_id === id(0))).toMatchObject({
      display_name: 'Ranked Player 1',
      is_self: true
    });
    const first = await viewer(0);
    expect(first).toMatchObject({ total: 8, unranked: 1, next_cursor: null });
    await expectHistoryAgrees(entries);
  });

  it('returns self and the neighbours on the first page, also when outside it', async () => {
    const first = await page(kit.players[2]!, { limit: 1 });
    expect(first.entries).toHaveLength(1);
    expect(first.self).toMatchObject({ position: 1, is_self: true });
    expect(first.ahead).toBeNull();
    expect(first.behind!.position).toBe(3);
    expect(indexOf(first.tied)).toBe(3);

    const middle = await page(kit.players[0]!, { limit: 1 });
    expect(middle.self!.position).toBe(3);
    expect(middle.ahead!.position).toBe(1);
    expect(middle.behind!.position).toBe(5);
    expect(indexOf(middle.tied)).toBe(1);

    const last = await viewer(4);
    expect(last.self!.position).toBe(5);
    expect(last.ahead!.position).toBe(3);
    expect(last.behind).toBeNull();

    const later = await page(kit.players[0]!, { limit: 2, cursor: middle.next_cursor });
    expect(later).toMatchObject({ self: null, ahead: null, behind: null, tied: null, total: 8 });

    const levelless = await page(unrated);
    expect(levelless).toMatchObject({ self: null, ahead: null, tied: null, total: 8 });
    expect(levelless.entries).toHaveLength(8);

    const alone = crypto.randomUUID();
    extraCommunities.push(alone);
    // Owned by an outsider without a level, so the caller is the only ranked member.
    const keeper = await signUpFixtureActor(environment.env!, 'ranking-owner');
    await insertFixtureCommunity({
      id: alone,
      visibility: 'private',
      adminId: keeper.id,
      memberIds: [id(4)]
    });
    const solo = await page(kit.players[4]!, { community: alone });
    expect(solo).toMatchObject({ total: 1, unranked: 1, ahead: null, behind: null, tied: null });
    // The same member has one level and a place of its own per community.
    expect(solo.self).toMatchObject({ position: 1, level: last.self!.level });
  });

  it('moves places with confirmed results and follows a level change that moved no place', async () => {
    await confirmWin(900);
    const afterFirst = (await viewer(0)).entries;
    const winner = afterFirst.find((entry) => entry.player_id === id(0))!;
    expect(winner).toMatchObject({ position: 1, movement: 2, competitive_matches: 1 });
    await expectHistoryAgrees(afterFirst);

    await confirmWin(600);
    const afterSecond = (await viewer(0)).entries;
    const again = afterSecond.find((entry) => entry.player_id === id(0))!;
    expect(again.position).toBe(1);
    expect(again.level).toBeGreaterThan(winner.level);
    await expectHistoryAgrees(afterSecond);

    // A repair of the history gives the same places as the list.
    const [repair] = await sqlRows(
      `select public.statistics_rank_rebuild(${T(kit.communityId)}) as r`
    );
    expect(asRecord(repair!['r'])).toMatchObject({ changed: 0 });
    expect((await viewer(0)).entries).toEqual(afterSecond);
  });

  it('drops a leaver at once, accepts their cursor and lists them again after rejoining', async () => {
    const before = (await viewer(0)).entries;
    const leaver = before[2]!;
    const index = indexOf(leaver)!;
    await setMembershipHistory(kit.communityId, leaver.player_id, [
      { activatedAt: since(), validUntil: new Date().toISOString() }
    ]);
    const without = await viewer(0);
    expect(without.total).toBe(7);
    expect(without.entries.map((entry) => entry.player_id)).not.toContain(leaver.player_id);
    const rest = await page(kit.players[0]!, {
      cursor: { level: leaver.level, player_id: leaver.player_id }
    });
    expect(rest.entries.map((entry) => entry.player_id)).toEqual(
      before.slice(3).map((entry) => entry.player_id)
    );
    // The former member reads nothing.
    const former = await kit.players[index]!.client.rpc('get_community_skill_ranking', {
      p_community_id: kit.communityId
    });
    expect(former.error).toMatchObject({ code: '42501', message: 'RANKING_FORBIDDEN' });

    await setMembershipHistory(kit.communityId, leaver.player_id, [{ activatedAt: since() }]);
    const rejoined = await viewer(0);
    expect(rejoined.total).toBe(8);
    await expectHistoryAgrees(rejoined.entries);
  });

  it('gives outsiders the same error for a real and an unknown community', async () => {
    const call = (actor: Pick<ManagementActor, 'client'>, community: string) =>
      actor.client.rpc('get_community_skill_ranking', { p_community_id: community });
    const stranger = await kit.actor();
    const pending = await kit.actor();
    await setMembershipHistory(kit.communityId, pending.id, [{ activatedAt: null }]);
    for (const outsider of [stranger, pending])
      for (const community of [kit.communityId, crypto.randomUUID()]) {
        const result = await call(outsider, community);
        expect(result.data).toBeNull();
        expect(result.error).toMatchObject({ code: '42501', message: 'RANKING_FORBIDDEN' });
      }

    const provisional = await signUpFixtureActor(environment.env!, 'ranking');
    await fixtureSql(
      `insert into public.player_profiles(user_id, display_name, preferred_side, is_provisional, rating_input_source, estimated_level, invited_by, invited_at, source_match_event_id)
       values (${T(provisional.id)}, 'Provisional', 'EITHER', true, 'creator_estimated', 3.0, ${T(id(0))}, now(), ${T((await kit.plainEvent()).id)});`
    );
    const restricted = await call(provisional, kit.communityId);
    expect(restricted.error).toMatchObject({ message: 'PROVISIONAL_PLAYER_RESTRICTED' });
    await fixtureSql(`delete from public.player_profiles where user_id = ${T(provisional.id)};`);

    const anon = createClient(environment.env!.url, environment.env!.key, {
      auth: { persistSession: false }
    });
    expect((await call({ client: anon }, kit.communityId)).error).not.toBeNull();
    const [grants] = await sqlRows(
      `select has_function_privilege('anon', 'public.get_community_skill_ranking(uuid,numeric,uuid,integer)', 'execute') as anon,
        has_function_privilege('service_role', 'public.get_community_skill_ranking(uuid,numeric,uuid,integer)', 'execute') as service,
        has_function_privilege('authenticated', 'public.get_community_skill_ranking(uuid,numeric,uuid,integer)', 'execute') as member`
    );
    expect(grants).toEqual({ anon: false, service: false, member: true });

    for (const args of [{ p_limit: 0 }, { p_limit: 101 }, { p_after_level: 3 }]) {
      const invalid = await kit.players[0]!.client.rpc('get_community_skill_ranking', {
        p_community_id: kit.communityId,
        ...args
      });
      expect(invalid.error).toMatchObject({ message: 'RANKING_INVALID_INPUT' });
    }
  });

  it('never lists an erased account', async () => {
    const erased = id(7);
    await eraseAccount(erased);
    const result = await viewer(0);
    expect(result.total).toBe(7);
    expect(result.entries.map((entry) => entry.player_id)).not.toContain(erased);
    expect(JSON.stringify(result)).not.toContain('Ranked Player 8');
  });
});
