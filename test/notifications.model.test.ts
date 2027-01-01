import { describe, expect, it } from 'vitest';
import { notificationBadge } from '../src/features/notifications/notification-model';
import { daysAgo, fullTime, shortTime } from '../src/features/notifications/notification-time';
import {
  decodeLevelReviewNotificationContext,
  decodeMatchNotificationContext,
  decodeNotificationTarget,
  decodeResultNotificationContext,
  notificationMatchHref,
  notificationRepairDiagnosticsHref,
  notificationResultHref
} from '../src/features/notifications/notification-target';

const eventId = '123e4567-e89b-12d3-a456-426614174000';
const communityId = '223e4567-e89b-12d3-a456-426614174001';
const proposalId = '323e4567-e89b-12d3-a456-426614174002';
const notificationId = '423e4567-e89b-12d3-a456-426614174003';
const validResultContext = {
  notification_id: notificationId,
  notification_kind: 'result_review_needed',
  match_event_id: eventId,
  community_id: communityId,
  proposal_id: proposalId,
  proposal_version: 2,
  group_number: 3,
  proposal_status: 'pending',
  current_version: 2,
  current_status: 'pending',
  is_current: true,
  classification: 'team_a',
  winner_sets: 2,
  loser_sets: 0,
  score: '6–4, 6–3',
  submitted_by_name: 'Ari',
  review_deadline_at: '2026-10-31T12:00:00.000Z',
  venue: 'Central Court',
  starts_at: '2026-10-29T12:00:00.000Z',
  timezone: 'America/Sao_Paulo',
  entry_ready: false
};

describe('notification display model', () => {
  it.each(['result_amendment_requested', 'result_amendment_accepted', 'result_amendment_rejected'])(
    'decodes %s with historical proposal anchors',
    (kind) => {
      const context = decodeResultNotificationContext({
        ...validResultContext,
        notification_kind: kind
      });
      expect(notificationResultHref(context)).toContain('result_proposal=' + proposalId);
      expect(notificationResultHref(context)).toContain('result_version=2');
      expect(notificationResultHref(context)).toContain('#result-group-3');
    }
  );
  it('allows only fixed authorized destination paths and rejects external/stale context', () => {
    const base = {
      target_status: 'destination_available',
      community_id: null,
      community_name: null,
      invitation_id: null,
      membership_status: null
    };
    for (const destination_href of [
      '/players/' + eventId,
      '/level-reviews/' + eventId,
      '/platform-admin/level-reviews/' + eventId,
      '/community/' + communityId + '/leagues/' + eventId
    ])
      expect(decodeNotificationTarget({ ...base, destination_href }).destination_href).toBe(
        destination_href
      );
    for (const destination_href of [
      '//evil.example',
      'https://evil.example',
      '/players/' + eventId + '?next=//evil.example',
      '/players/../admin',
      undefined
    ])
      expect(() => decodeNotificationTarget({ ...base, destination_href })).toThrow(
        'INVALID_NOTIFICATION_TARGET'
      );
    expect(() =>
      decodeNotificationTarget({
        ...base,
        destination_href: '/players/' + eventId,
        result_context: validResultContext
      })
    ).toThrow('INVALID_NOTIFICATION_TARGET');
  });
  it('labels a row by its age in the community zone, across midnight', () => {
    const asOf = '2026-10-15T00:05:00Z';
    const short = (instant: string, zone = 'UTC', locale = 'en') =>
      shortTime(instant, asOf, locale, zone);
    expect(short('2026-10-15T00:04:30Z')).toBe('Now');
    expect(short('2026-10-15T00:01:00Z')).toBe('4 min');
    expect(short('2026-10-14T23:59:00Z')).toBe('Yesterday');
    expect(short('2026-10-14T23:59:00Z', 'America/Sao_Paulo')).toBe('6 min');
    expect(short('2026-10-11T12:00:00Z')).toBe('Sun');
    expect(short('2026-10-01T12:00:00Z')).toBe('Oct 1');
    expect(short('2026-10-14T23:59:00Z', 'UTC', 'es')).toBe('Ayer');
    expect(daysAgo('2026-10-14T23:59:00Z', asOf, 'UTC')).toBe(1);
  });

  it('counts calendar days over a daylight saving change', () => {
    // Europe/Madrid falls back on 2026-10-25: that day is 25 hours long.
    const asOf = '2026-10-25T22:30:00Z';
    expect(shortTime('2026-10-24T22:30:00Z', asOf, 'en', 'Europe/Madrid')).toBe('24 hr');
    expect(daysAgo('2026-10-24T21:30:00Z', asOf, 'Europe/Madrid')).toBe(1);
    expect(fullTime('2026-10-24T22:30:00Z', 'en', 'Europe/Madrid')).toContain('October 25, 2026');
  });

  it('caps only visual badge and preserves full count in label', () => {
    expect(notificationBadge(125, (key) => key)).toEqual({
      visual: '99+',
      label: 'notifications.badge_other'
    });
    expect(notificationBadge(null, (key) => key).visual).toBeNull();
  });

  it('builds a validated result deep link with event identity separate from proposal identity', () => {
    const context = decodeResultNotificationContext(validResultContext);

    const href = notificationResultHref(context);
    const url = new URL(href, 'https://example.test');
    expect(url.pathname).toBe(`/matches/${eventId}`);
    expect(url.searchParams.get('result_group')).toBe('3');
    expect(url.searchParams.get('result_proposal')).toBe(proposalId);
    expect(url.searchParams.get('result_version')).toBe('2');
    expect(url.hash).toBe('#result-group-3');
    expect(context.winner_sets).toBe(2);
    expect(context.loser_sets).toBe(0);
  });

  it('reads whether an admin can settle a dispute, as false when an older database omits it', () => {
    const disputed = { ...validResultContext, notification_kind: 'result_disputed' };
    expect(decodeResultNotificationContext(disputed).caller_can_settle).toBe(false);
    expect(
      decodeResultNotificationContext({ ...disputed, caller_can_settle: true }).caller_can_settle
    ).toBe(true);
    for (const context of [
      { ...disputed, caller_can_settle: 'yes' },
      { ...validResultContext, caller_can_settle: true }
    ])
      expect(() => decodeResultNotificationContext(context)).toThrow(
        'INVALID_NOTIFICATION_RESULT_CONTEXT'
      );
  });

  it('takes an admin who can settle to the decision, everybody else to the match', () => {
    const disputed = { ...validResultContext, notification_kind: 'result_disputed' };
    const settle = decodeResultNotificationContext({ ...disputed, caller_can_settle: true });
    expect(notificationResultHref(settle)).toBe(
      `/matches/${eventId}/results/${proposalId}/dispute`
    );
    const read = new URL(
      notificationResultHref(decodeResultNotificationContext(disputed)),
      'https://example.test'
    );
    expect(read.pathname).toBe(`/matches/${eventId}`);
  });

  it('keeps superseded notifications historical and points only to the selected group', () => {
    const context = decodeResultNotificationContext({
      notification_id: notificationId,
      notification_kind: 'result_added',
      match_event_id: eventId,
      community_id: communityId,
      proposal_id: proposalId,
      proposal_version: 1,
      group_number: 1,
      proposal_status: 'superseded',
      current_version: 2,
      current_status: 'pending',
      is_current: false,
      classification: 'team_b',
      winner_sets: 2,
      loser_sets: 1,
      score: '4–6, 6–4, 4–6',
      submitted_by_name: 'Ari',
      review_deadline_at: '2026-10-30T12:00:00.000Z',
      venue: 'Central Court',
      starts_at: '2026-10-29T12:00:00.000Z',
      timezone: 'UTC',
      entry_ready: false
    });

    expect(context.proposal_version).toBe(1);
    expect(context.current_version).toBe(2);
    expect(context.is_current).toBe(false);
    expect(notificationResultHref(context)).toContain('#result-group-1');
    expect(() => decodeResultNotificationContext({ ...context, is_current: true })).toThrow(
      'INVALID_NOTIFICATION_RESULT_CONTEXT'
    );
  });

  it.each([
    { winner_sets: undefined },
    { winner_sets: null },
    { winner_sets: 0 },
    { winner_sets: 1.5 },
    { loser_sets: null },
    { loser_sets: -1 },
    { loser_sets: 0.5 },
    { classification: 'draw', winner_sets: 2, loser_sets: 0 },
    { classification: 'incomplete', winner_sets: null, loser_sets: 0 }
  ])('rejects malformed or inconsistent set counts: %o', (overrides) => {
    expect(() => decodeResultNotificationContext({ ...validResultContext, ...overrides })).toThrow(
      'INVALID_NOTIFICATION_RESULT_CONTEXT'
    );
  });

  it.each(['draw', 'incomplete'] as const)(
    'accepts null set counts for %s outcomes',
    (classification) => {
      const context = decodeResultNotificationContext({
        ...validResultContext,
        classification,
        winner_sets: null,
        loser_sets: null
      });

      expect(context.classification).toBe(classification);
      expect(context.winner_sets).toBeNull();
      expect(context.loser_sets).toBeNull();
    }
  );

  it('accepts event-ready contexts but rejects a proposal UUID used as an event target', () => {
    const context = decodeResultNotificationContext({
      notification_id: notificationId,
      notification_kind: 'result_entry_ready',
      match_event_id: eventId,
      community_id: communityId,
      proposal_id: null,
      proposal_version: null,
      group_number: null,
      proposal_status: null,
      current_version: null,
      current_status: null,
      is_current: true,
      classification: null,
      winner_sets: null,
      loser_sets: null,
      score: null,
      submitted_by_name: null,
      review_deadline_at: null,
      venue: 'Central Court',
      starts_at: '2026-10-29T12:00:00.000Z',
      timezone: 'UTC',
      entry_ready: true
    });
    expect(notificationResultHref(context)).toBe(`/matches/${eventId}`);
    expect(() =>
      decodeNotificationTarget({
        target_status: 'result_available',
        community_id: communityId,
        community_name: null,
        invitation_id: null,
        membership_status: null,
        match_event_id: proposalId,
        match_available: true,
        result_context: context
      })
    ).toThrow('INVALID_NOTIFICATION_TARGET');
  });
});

describe('repair failure notice diagnostics link', () => {
  it('links only a failed repair notice to its community repair diagnostics', () => {
    const failed = decodeResultNotificationContext({
      ...validResultContext,
      notification_kind: 'result_repair_failed'
    });
    expect(notificationRepairDiagnosticsHref(failed)).toBe(`/community/${communityId}/repairs`);
    expect(
      notificationRepairDiagnosticsHref(decodeResultNotificationContext(validResultContext))
    ).toBeNull();
  });
});

describe('teams, sets and levels on a result notification', () => {
  const details = {
    sets: [{ position: 1, team_a_games: 6, team_b_games: 4, completed: true }],
    team_a: [
      { display_name: 'Ari', is_self: true },
      { display_name: null, is_self: false }
    ],
    team_b: [
      { display_name: 'Bo', is_self: false },
      { display_name: 'Cy', is_self: false }
    ],
    caller_side: 'team_a',
    level_before: 3.76,
    level_after: 3.82,
    rating_pending: false
  };
  const confirmed = { ...validResultContext, notification_kind: 'result_confirmed', ...details };

  it('reads every field, and null when an older database omits them', () => {
    expect(decodeResultNotificationContext(confirmed)).toMatchObject(details);
    expect(decodeResultNotificationContext(validResultContext)).toMatchObject({
      sets: null,
      team_a: null,
      team_b: null,
      caller_side: null,
      level_before: null,
      level_after: null,
      rating_pending: false
    });
  });

  it('drops anything but the name and self flag of a player', () => {
    const context = decodeResultNotificationContext({
      ...confirmed,
      team_a: [{ ...details.team_a[0], user_id: eventId }, details.team_a[1]]
    });
    expect(JSON.stringify(context.team_a)).not.toContain(eventId);
  });

  it.each([
    { sets: [] },
    { sets: [{ position: 2, team_a_games: 6, team_b_games: 4, completed: true }] },
    { team_a: [details.team_a[0]] },
    { team_b: null },
    { caller_side: 'team_c' },
    { level_before: null },
    { level_after: 8 },
    { rating_pending: true },
    { auto_confirmed: 'yes' },
    { notification_kind: 'result_added' }
  ])('rejects a malformed value: %o', (overrides) => {
    expect(() => decodeResultNotificationContext({ ...confirmed, ...overrides })).toThrow(
      'INVALID_NOTIFICATION_RESULT_CONTEXT'
    );
  });

  it('reads the previous level of an approved review only', () => {
    const review = {
      request_id: eventId,
      outcome: 'approved',
      requested_min_level: 4,
      requested_max_level: 4,
      approved_level: 4,
      decided_at: '2026-10-29T12:00:00.000Z',
      decision_note: 'Checked.',
      adjustment_id: proposalId
    };
    expect(decodeLevelReviewNotificationContext(review).previous_level).toBeNull();
    expect(
      decodeLevelReviewNotificationContext({ ...review, previous_level: 3.5 }).previous_level
    ).toBe(3.5);
    expect(() =>
      decodeLevelReviewNotificationContext({ ...review, previous_level: '3.5' })
    ).toThrow('INVALID_NOTIFICATION_LEVEL_REVIEW_CONTEXT');
    expect(() =>
      decodeLevelReviewNotificationContext({
        ...review,
        outcome: 'rejected',
        approved_level: null,
        adjustment_id: null,
        previous_level: 3.5
      })
    ).toThrow('INVALID_NOTIFICATION_LEVEL_REVIEW_CONTEXT');
  });

  it('checks the fields that let an organizer answer a place request', () => {
    const answer = {
      registration_attempt_id: eventId,
      registration_status: 'pending',
      can_decide: true
    };
    expect(decodeMatchNotificationContext(answer)).toEqual(answer);
    expect(decodeMatchNotificationContext({ venue: 'Central' })).toEqual({
      venue: 'Central',
      registration_attempt_id: null,
      registration_status: null,
      can_decide: null
    });
    for (const overrides of [
      { registration_status: 'open' },
      { registration_status: 'closed' },
      { can_decide: 'yes' },
      { registration_attempt_id: null }
    ])
      expect(() => decodeMatchNotificationContext({ ...answer, ...overrides })).toThrow(
        'INVALID_NOTIFICATION_MATCH_CONTEXT'
      );
  });
});

describe('the link of a match notification', () => {
  it('needs the kind and the match id only: a place request opens the requests', () => {
    expect(notificationMatchHref('match_registration_requested', eventId)).toBe(
      `/matches/${eventId}/requests`
    );
    for (const kind of ['match_registration_approved', null, undefined])
      expect(notificationMatchHref(kind, eventId)).toBe(`/matches/${eventId}`);
  });
});
