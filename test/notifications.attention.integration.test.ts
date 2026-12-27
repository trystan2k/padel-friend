import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decodeMatchNotificationContext,
  decodeResultNotificationContext
} from '../src/features/notifications/notification-target';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { asRecord, fixtureSql, sqlRows } from './helpers/match-registration-sql';
import { createResultAmendmentFixtures } from './helpers/result-amendment-fixtures';
import { drainDueRegistrationCutoffs, grantPlatformAdmin } from './helpers/level-review-fixtures';
import { revokePlatformAdmin, submitRequest } from './helpers/level-review-fixtures';
import type { ManagementActor } from './helpers/match-management-fixtures';

const environment = localSupabaseEnv();

/** Owns throwaway communities that outlive the fixture cleanup (their audit log forbids it). */
async function unregisteredUser() {
  const { url, key } = environment.env!;
  const { data, error } = await createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  }).auth.signUp({
    email: `attention-${crypto.randomUUID()}@test.local`,
    password: 'Password123!'
  });
  if (error || !data.user) throw new Error('Fixture signup failed');
  return data.user.id;
}

describe.skipIf(!environment.env)('notifications that need an answer', { timeout: 300_000 }, () => {
  let f: Awaited<ReturnType<typeof createResultAmendmentFixtures>>;
  const privateCommunities: string[] = [];
  let platformAdmin: ManagementActor | undefined;

  beforeAll(async () => {
    if (!environment.env) throw new Error(environment.reason);
    f = await createResultAmendmentFixtures(environment.env);
  });

  afterAll(async () => {
    if (!environment.env) return;
    if (platformAdmin) await revokePlatformAdmin(platformAdmin.id);
    await drainDueRegistrationCutoffs();
    // Rows the fixture registry does not know about.
    for (const communityId of privateCommunities)
      await fixtureSql(
        `delete from public.community_invitations where community_id='${communityId}'`
      );
    await f?.cleanup();
  }, 300_000);

  async function attention(actor: ManagementActor, args: Record<string, unknown> = {}) {
    const result = await actor.client.rpc('get_my_notification_attention', args);
    expect(result.error).toBeNull();
    return result.data ?? [];
  }

  /** The caller's waiting notices about one target; other cases share the actors. */
  const waiting = async (actor: ManagementActor, targetId: string) =>
    (await attention(actor)).filter((row) => row.target_id === targetId);

  async function noticeId(recipient: string, eventKey: string) {
    const [row] = await sqlRows(
      `select id::text from public.notifications where recipient_user_id='${recipient}' and event_key='${eventKey}'`
    );
    expect(row).toBeDefined();
    return String(row!['id']);
  }

  const persist = (
    recipient: string,
    eventKey: string,
    kind: string,
    category: string,
    targetType: string,
    targetId: string,
    communityId: string | null
  ) =>
    fixtureSql(
      `select public.persist_notification('${recipient}','${eventKey}','${kind}','${category}','${targetType}','${targetId}',${communityId ? `'${communityId}'` : 'null'})`
    );

  async function matchContext(actor: ManagementActor, notificationId: string) {
    const result = await actor.client.rpc('get_my_match_notification_contexts', {
      p_notification_ids: [notificationId]
    });
    expect(result.error).toBeNull();
    const [row] = result.data ?? [];
    return row ? decodeMatchNotificationContext(row) : null;
  }

  async function placeRequest() {
    const requester = await f.actor();
    const event = await f.event();
    const submitted = await f.rpc(requester, 'submit_match_registration', {
      p_match_event_id: event.id
    });
    expect(submitted.error).toBeNull();
    const [row] = await sqlRows(
      `select r.id::text as registration_id, r.current_attempt_id::text as attempt_id, r.lifecycle::text as lifecycle
         from public.match_event_registrations r where r.match_event_id='${event.id}' and r.user_id='${requester.id}'`
    );
    expect(row!['lifecycle']).toBe('pending');
    const attemptId = String(row!['attempt_id']);
    const notificationId = await noticeId(
      f.creator.id,
      `match.registration_requested:${String(row!['registration_id'])}:${attemptId}`
    );
    return { requester, eventId: event.id, attemptId, notificationId };
  }

  const decide = async (eventId: string, attemptId: string, decision: 'approve' | 'reject') => {
    const result = await f.rpc(f.creator, 'decide_match_registration', {
      p_match_event_id: eventId,
      p_attempt_id: attemptId,
      p_decision: decision
    });
    expect(result.error).toBeNull();
  };

  it('returns a place request to the organizer only, with its attempt, until it is answered', async () => {
    const request = await placeRequest();
    const [row] = await waiting(f.creator, request.eventId);
    expect(row).toMatchObject({ id: request.notificationId, kind: 'match_registration_requested' });
    expect(row!.deadline_at).not.toBeNull();
    expect(await waiting(f.players[1]!, request.eventId)).toEqual([]);
    expect(await waiting(request.requester, request.eventId)).toEqual([]);
    expect(await waiting(f.outsider, request.eventId)).toEqual([]);

    expect(await matchContext(f.creator, request.notificationId)).toMatchObject({
      registration_attempt_id: request.attemptId,
      registration_status: 'pending',
      can_decide: true
    });
    expect(await matchContext(f.players[1]!, request.notificationId)).toBeNull();

    // Read is not answered.
    await f.creator.client.rpc('mark_notification_read', {
      p_notification_id: request.notificationId
    });
    expect(await waiting(f.creator, request.eventId)).toHaveLength(1);

    await decide(request.eventId, request.attemptId, 'approve');
    expect(await waiting(f.creator, request.eventId)).toEqual([]);
    expect(await matchContext(f.creator, request.notificationId)).toMatchObject({
      registration_status: 'accepted',
      can_decide: false
    });
  });

  it('closes a place request at the cutoff and when the organizer changes', async () => {
    const rejected = await placeRequest();
    await decide(rejected.eventId, rejected.attemptId, 'reject');
    expect(await waiting(f.creator, rejected.eventId)).toEqual([]);
    expect(await matchContext(f.creator, rejected.notificationId)).toMatchObject({
      registration_status: 'rejected',
      can_decide: false
    });

    const closed = await placeRequest();
    await f.setCutoff(closed.eventId, "now()-interval '1 minute'");
    expect(await waiting(f.creator, closed.eventId)).toEqual([]);
    expect(await matchContext(f.creator, closed.notificationId)).toMatchObject({
      registration_status: 'closed',
      can_decide: false
    });

    const moved = await placeRequest();
    await fixtureSql(`do $$ begin
      alter table public.match_events disable trigger match_event_immutable;
      update public.match_events set created_by='${f.admin.id}' where id='${moved.eventId}';
      alter table public.match_events enable trigger match_event_immutable;
    end $$;`);
    expect(await waiting(f.creator, moved.eventId)).toEqual([]);
    expect(await matchContext(f.creator, moved.notificationId)).toMatchObject({
      registration_attempt_id: null,
      registration_status: null,
      can_decide: null
    });
    // The new organizer is not the recipient of the old notice.
    expect(await waiting(f.admin, moved.eventId)).toEqual([]);
  });

  it('returns a reconfirmation and a match invitation only while they are open', async () => {
    const player = f.players[1]!;
    const invitee = f.players[2]!;
    const event = await f.event({ accepted: [player], invites: [invitee] });
    // The registration and its attempt must agree, inside one transaction.
    const own = `match_event_id='${event.id}' and user_id='${player.id}'`;
    await fixtureSql(`do $$ begin
      alter table public.match_events disable trigger match_event_immutable;
      update public.match_events set reconfirmation_generation=1 where id='${event.id}';
      alter table public.match_events enable trigger match_event_immutable;
      update public.match_event_registrations set required_generation=1, participation_status=null where ${own};
      update public.match_event_registration_attempts set required_generation=1 where ${own};
    end $$;`);
    await persist(
      player.id,
      `match.reconfirmation_required:${event.id}:1`,
      'match_reconfirmation_required',
      'matches',
      'match_event',
      event.id,
      f.communityId
    );
    expect((await waiting(player, event.id)).map((row) => row.kind)).toEqual([
      'match_reconfirmation_required'
    ]);
    expect((await waiting(invitee, event.id)).map((row) => row.kind)).toEqual([
      'match_event_invitation'
    ]);
    expect(await waiting(f.outsider, event.id)).toEqual([]);

    const confirmed = await f.rpc(player, 'reconfirm_match_registration', {
      p_match_event_id: event.id,
      p_attempt_id: await f.latestAttemptId(event.id, player.id),
      p_generation: 1,
      p_request_id: crypto.randomUUID()
    });
    expect(confirmed.error).toBeNull();
    expect(await waiting(player, event.id)).toEqual([]);

    const declined = await f.rpc(invitee, 'respond_match_event_invitation', {
      p_invitation_id: event.invites.get(invitee.id),
      p_match_event_id: event.id,
      p_response: 'decline'
    });
    expect(declined.error).toBeNull();
    expect(await waiting(invitee, event.id)).toEqual([]);

    const late = await f.event({ invites: [invitee] });
    expect(await waiting(invitee, late.id)).toHaveLength(1);
    await f.setStarted(late.id);
    expect(await waiting(invitee, late.id)).toEqual([]);
  });

  it('returns a community invitation until it expires, is revoked or is redeemed', async () => {
    const invitee = f.outsider;
    const owner = await unregisteredUser();
    // One open invitation per community and invitee, so each case has its own community.
    const invite = async (expires: string) => {
      const communityId = crypto.randomUUID();
      privateCommunities.push(communityId);
      await fixtureSql(`insert into public.communities(id,name,visibility,created_by)
        values ('${communityId}','Attention private','private','${owner}')`);
      const id = crypto.randomUUID();
      await fixtureSql(`insert into public.community_invitations(id,community_id,invitee_user_id,issued_by,token_hash,expires_at,created_at)
        values ('${id}','${communityId}','${invitee.id}','${f.creator.id}','${crypto.randomUUID().replaceAll('-', '')}${crypto.randomUUID().replaceAll('-', '')}',${expires},now()-interval '2 days')`);
      await persist(
        invitee.id,
        `community.invitation:${id}`,
        'community_invitation',
        'community',
        'community_invitation',
        id,
        communityId
      );
      return id;
    };
    const open = await invite("now()+interval '1 day'");
    const expired = await invite("now()-interval '1 hour'");
    expect(await waiting(invitee, open)).toHaveLength(1);
    expect((await waiting(invitee, open))[0]!.deadline_at).not.toBeNull();
    expect(await waiting(invitee, expired)).toEqual([]);
    expect(await waiting(f.creator, open)).toEqual([]);

    await fixtureSql(`update public.community_invitations set revoked_at=now() where id='${open}'`);
    expect(await waiting(invitee, open)).toEqual([]);

    const redeemed = await invite("now()+interval '1 day'");
    await fixtureSql(
      `update public.community_invitations set redeemed_at=now() where id='${redeemed}'`
    );
    expect(await waiting(invitee, redeemed)).toEqual([]);
  });

  async function reviewCapabilities(actor: ManagementActor, eventId: string) {
    const result = await actor.client.rpc('get_match_event_result_proposals', {
      p_match_event_id: eventId
    });
    expect(result.error).toBeNull();
    return asRecord(result.data![0]);
  }

  it('keeps one review item per result, matching can_reject and the own approval', async () => {
    const eventId = await f.protectedEvent();
    const [submitter, partner, opponent, secondOpponent] = f.players;
    const submitted = await f.submit(eventId, { submitter: f.creator });
    expect(submitted.error).toBeNull();
    const proposalId = String(asRecord(submitted.data).proposal_id);
    const original = await noticeId(opponent!.id, `result.submitted:${proposalId}:v1`);
    await fixtureSql(`select public.persist_match_result_notification('${opponent!.id}',
      'result.deadline_reminder:${proposalId}:v1','result_deadline_reminder','${eventId}','${f.communityId}','${proposalId}',1)`);

    for (const actor of [submitter!, partner!, opponent!, secondOpponent!, f.admin]) {
      const capabilities = await reviewCapabilities(actor, eventId);
      const items = await waiting(actor, eventId);
      expect(items.length > 0).toBe(capabilities['can_reject'] === true);
    }
    const items = await waiting(opponent!, eventId);
    expect(items).toHaveLength(1);
    expect(items[0]!.kind).toBe('result_deadline_reminder');
    expect(items[0]!.id).not.toBe(original);
    expect(items[0]!.deadline_at).not.toBeNull();

    // Partner approval is impossible, an opponent approval answers the item while pending.
    const approval = await f.rpc(opponent!, 'review_match_event_result', {
      p_proposal_id: proposalId,
      p_expected_version: 1,
      p_decision: 'approve',
      p_reason_code: null,
      p_reason_note: null,
      p_request_id: crypto.randomUUID()
    });
    expect(approval.error).toBeNull();
    expect(await waiting(opponent!, eventId)).toEqual([]);
  });

  it('gives a disputed result to community admins only', async () => {
    const eventId = await f.protectedEvent();
    const [, partner, opponent] = f.players;
    const submitted = await f.submit(eventId, { submitter: f.creator });
    const proposalId = String(asRecord(submitted.data).proposal_id);
    const disputed = await f.rpc(opponent!, 'review_match_event_result', {
      p_proposal_id: proposalId,
      p_expected_version: 1,
      p_decision: 'reject',
      p_reason_code: 'SCORE_INCORRECT',
      p_reason_note: null,
      p_request_id: crypto.randomUUID()
    });
    expect(disputed.error).toBeNull();
    expect((await waiting(f.creator, eventId)).map((row) => row.kind)).toEqual(['result_disputed']);
    expect(await waiting(partner!, eventId)).toEqual([]);
    expect(await waiting(opponent!, eventId)).toEqual([]);

    const resolved = await f.rpc(f.creator, 'resolve_result_dispute', {
      p_proposal_id: proposalId,
      p_expected_candidate_version: 1,
      p_decision: 'uphold',
      p_justification: 'The score is right',
      p_command_id: crypto.randomUUID()
    });
    expect(resolved.error).toBeNull();
    expect(await waiting(f.creator, eventId)).toEqual([]);
  });

  it('asks for a missing result until every full group has one', async () => {
    const eventId = await f.protectedEvent();
    await fixtureSql(`do $$ declare v uuid; begin
      v := public.persist_notification('${f.creator.id}','result.entry_ready:${eventId}',
        'result_entry_ready','results','match_event','${eventId}','${f.communityId}');
      insert into public.match_event_result_entry_ready_dispatch(match_event_id,creator_user_id,notification_id)
      values ('${eventId}','${f.creator.id}',v);
    end $$;`);
    const kinds = async () => (await waiting(f.creator, eventId)).map((row) => row.kind);
    // Two full groups of four: one result leaves the other group open.
    expect(await kinds()).toEqual(['result_entry_ready']);
    expect(await waiting(f.admin, eventId)).toEqual([]);
    expect((await f.submit(eventId, { submitter: f.creator })).error).toBeNull();
    expect(await kinds()).toContain('result_entry_ready');
    expect((await f.submit(eventId, { submitter: f.creator, groupNumber: 2 })).error).toBeNull();
    expect(await kinds()).not.toContain('result_entry_ready');
  });

  it('returns an amendment request to deciders while it is requested', async () => {
    const group = await f.confirmedGroup();
    const [, requester, , other] = f.players;
    const requested = await f.request(requester!, group);
    expect(requested.error).toBeNull();
    const amendmentId = String(asRecord(requested.data).amendment_id);
    const kinds = async (actor: ManagementActor) =>
      (await waiting(actor, group.eventId)).map((row) => row.kind);
    expect(await kinds(f.creator)).toEqual(['result_amendment_requested']);
    expect(await kinds(f.admin)).toEqual(['result_amendment_requested']);
    expect(await kinds(requester!)).toEqual([]);
    expect(await kinds(other!)).toEqual([]);
    expect((await f.cancel(requester!, amendmentId)).error).toBeNull();
    expect(await kinds(f.creator)).toEqual([]);
  });

  it('returns a level review request to platform admins while it is open', async () => {
    platformAdmin = await f.actor();
    await grantPlatformAdmin(platformAdmin.id);
    const owner = f.players[2]!;
    const requestId = await submitRequest({ ...owner, email: '' });
    expect(await waiting(platformAdmin, requestId)).toHaveLength(1);
    expect(await waiting(owner, requestId)).toEqual([]);
    const marked = await platformAdmin.client.rpc('mark_level_review_under_review', {
      p_request_id: requestId
    });
    expect(marked.error).toBeNull();
    expect(await attention(platformAdmin, { p_category: 'rankings' })).toHaveLength(1);
    expect(await attention(platformAdmin, { p_category: 'matches' })).toEqual([]);

    await revokePlatformAdmin(platformAdmin.id);
    expect(await waiting(platformAdmin, requestId)).toEqual([]);
    await grantPlatformAdmin(platformAdmin.id);
    expect(
      (await owner.client.rpc('cancel_level_review_request', { p_request_id: requestId })).error
    ).toBeNull();
    expect(await waiting(platformAdmin, requestId)).toEqual([]);
  });

  it('finds an old notice behind 5,000 newer ones, orders, counts and bounds the read', async () => {
    const organizer = await f.actor();
    await fixtureSql(`insert into public.community_members(community_id,user_id,role,status,valid_from,activated_at)
      values ('${f.communityId}','${organizer.id}','member','active',now()-interval '1 minute',now()-interval '1 minute')`);
    const request = async (cutoff: string) => {
      const requester = await f.actor();
      const event = await f.event({ organizer, cutoff });
      const submitted = await f.rpc(requester, 'submit_match_registration', {
        p_match_event_id: event.id
      });
      expect(submitted.error).toBeNull();
      return event.id;
    };
    const later = await request("now()+interval '8 days'");
    const sooner = await request("now()+interval '2 days'");
    // Newer noise: 2,500 plain notices and 2,500 of an actionable kind with nothing to answer.
    // No ANALYZE on purpose: a burst of notices reaches the read before the statistics do.
    await fixtureSql(`insert into public.notifications(recipient_user_id,event_key,kind,category,target_type,target_id,community_id)
      select '${organizer.id}', 'attention.noise:' || g,
        case when g % 2 = 0 then 'match_event_updated' else 'match_reconfirmation_required' end,
        'matches', 'match_event', '${later}', '${f.communityId}'
      from generate_series(1, 5000) g;
      insert into public.notifications(recipient_user_id,event_key,kind,category,target_type,target_id,community_id)
      select '${f.creator.id}', 'attention.other:' || g, 'match_event_updated',
        'matches', 'match_event', '${later}', '${f.communityId}'
      from generate_series(1, 20000) g;`);

    const firstPage = await organizer.client
      .from('notifications')
      .select('target_id')
      .order('sequence', { ascending: false })
      .limit(21);
    expect(firstPage.data).toHaveLength(21);
    expect(firstPage.data!.map((row) => row.target_id)).not.toContain(sooner);

    const rows = await attention(organizer);
    expect(rows.map((row) => row.target_id)).toEqual([sooner, later]);
    expect(rows.map((row) => row.total_count)).toEqual([2, 2]);
    const limited = await attention(organizer, { p_limit: 1 });
    expect(limited.map((row) => [row.target_id, row.total_count])).toEqual([[sooner, 2]]);

    // EXPLAIN the function's own query, so the plan cannot drift from what runs.
    const [definition] = await sqlRows(
      `select prosrc from pg_proc where oid = 'public.get_my_notification_attention(text,integer)'::regprocedure`
    );
    const query = String(definition!['prosrc'])
      .split('return query')[1]!
      .split(/\nend\s*$/)[0]!
      .trim()
      .replace(/;$/, '')
      .replaceAll('v_uid', `'${organizer.id}'::uuid`)
      .replaceAll('v_now', 'clock_timestamp()')
      .replaceAll('v_platform_admin', 'false')
      .replaceAll('p_category', 'null::text')
      .replaceAll('p_limit', '20');
    // Without hash and merge joins, a join that re-runs rows per notice cannot hide: it shows as loops.
    const plan = JSON.stringify(
      await sqlRows(`set local enable_hashjoin = off; set local enable_mergejoin = off;
        explain (analyze, format json) ${query}`)
    );
    expect(plan).toContain('notifications_recipient_attention_idx');
    const loops = [...plan.matchAll(/"Actual Loops":(\d+)/g)].map((match) => Number(match[1]));
    expect(loops.length).toBeGreaterThan(0);
    expect(Math.max(...loops)).toBeLessThanOrEqual(5_000);
  });

  it('rejects an invalid category or limit and anonymous callers', async () => {
    for (const args of [
      { p_category: 'leagues' },
      { p_category: 'all' },
      { p_limit: 0 },
      { p_limit: 21 }
    ]) {
      const result = await f.creator.client.rpc('get_my_notification_attention', args);
      expect(result.error?.code).toBe('22023');
    }
    const [grants] = await sqlRows(`select
      has_function_privilege('anon','public.get_my_notification_attention(text,integer)','execute') as anon,
      has_function_privilege('authenticated','public.get_my_match_notification_contexts(uuid[])','execute') as match_context,
      has_function_privilege('anon','public.get_my_result_notification_contexts(uuid[])','execute') as anon_result`);
    expect(grants).toEqual({ anon: false, match_context: true, anon_result: false });
  });

  it('returns teams and sets of the linked version, without other user ids', async () => {
    const eventId = await f.protectedEvent();
    const [submitter, partner, opponent] = f.players;
    const submitted = await f.submit(eventId, { submitter: f.creator });
    const proposalId = String(asRecord(submitted.data).proposal_id);
    const notificationId = await noticeId(opponent!.id, `result.submitted:${proposalId}:v1`);
    const read = async () => {
      const result = await opponent!.client.rpc('get_my_result_notification_contexts', {
        p_notification_ids: [notificationId]
      });
      expect(result.error).toBeNull();
      return decodeResultNotificationContext(result.data![0]);
    };
    const context = await read();
    expect(context.caller_side).toBe('team_b');
    expect(context.sets).toHaveLength(1);
    expect(context.team_b!.map((player) => player.is_self)).toEqual([true, false]);
    expect(context.team_a!.map((player) => player.is_self)).toEqual([false, false]);
    expect(context).toMatchObject({ level_before: null, level_after: null, rating_pending: false });

    const raw = await opponent!.client
      .rpc('get_my_notification_target_v4', { p_notification_id: notificationId })
      .single();
    const payload = JSON.stringify(raw.data);
    for (const other of [submitter!, partner!]) expect(payload).not.toContain(other.id);

    // A correction with swapped teams leaves the old notice with its own facts.
    const corrected = await f.rpc(f.creator, 'correct_match_event_result', {
      p_proposal_id: proposalId,
      p_expected_version: 1,
      p_teams: {
        team_a: [submitter!.id, opponent!.id],
        team_b: [partner!.id, f.players[3]!.id]
      },
      p_sets: [
        { position: 1, team_a_games: 6, team_b_games: 0, completed: true },
        { position: 2, team_a_games: 6, team_b_games: 0, completed: true }
      ],
      p_played_local: {
        local: '2000-01-01 12:00:00',
        offset_seconds: 0,
        instant: '2000-01-01T12:00:00.000Z'
      },
      p_court_label: 'Court 4',
      p_request_id: crypto.randomUUID()
    });
    expect(corrected.error).toBeNull();
    const old = await read();
    expect(old).toMatchObject({ is_current: false, caller_side: 'team_b' });
    expect(old.sets).toEqual(context.sets);
    expect(old.team_a).toEqual(context.team_a);
  });
});
