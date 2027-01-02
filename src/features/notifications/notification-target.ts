import { waitingFor } from '../matches/match-model';
import { validateMatchUuid } from '../matches/matches.validators';

export type ResultNotificationKind =
  | 'result_review_needed'
  | 'result_added'
  | 'result_corrected'
  | 'result_disputed'
  | 'result_confirmed'
  | 'result_deadline_reminder'
  | 'result_entry_ready'
  | 'result_amendment_resolved'
  | 'result_amendment_requested'
  | 'result_amendment_accepted'
  | 'result_amendment_rejected'
  | 'result_repair_queued'
  | 'result_repair_applied'
  | 'result_repair_failed';

export type ResultNotificationSet = {
  position: number;
  team_a_games: number;
  team_b_games: number;
  completed: boolean;
};

export type ResultNotificationPlayer = { display_name: string | null; is_self: boolean };

export type ResultNotificationContext = {
  notification_id: string;
  notification_kind: ResultNotificationKind;
  match_event_id: string;
  community_id: string;
  proposal_id: string | null;
  proposal_version: number | null;
  group_number: number | null;
  proposal_status: 'pending' | 'disputed' | 'confirmed' | 'superseded' | null;
  current_version: number | null;
  current_status: 'pending' | 'disputed' | 'confirmed' | null;
  is_current: boolean;
  classification: 'team_a' | 'team_b' | 'draw' | 'incomplete' | null;
  winner_sets: number | null;
  loser_sets: number | null;
  score: string | null;
  submitted_by_name: string | null;
  review_deadline_at: string | null;
  venue: string;
  starts_at: string;
  timezone: string;
  entry_ready: boolean;
  // Null on an older database, so a surface shows nothing for them.
  sets?: ResultNotificationSet[] | null;
  team_a?: ResultNotificationPlayer[] | null;
  team_b?: ResultNotificationPlayer[] | null;
  caller_side?: 'team_a' | 'team_b' | null;
  level_before?: number | null;
  level_after?: number | null;
  rating_pending?: boolean;
  /** The official result was confirmed because the review window passed. */
  auto_confirmed?: boolean;
  /** A disputed first result that the caller can decide as community admin. */
  caller_can_settle?: boolean;
};

export type LevelReviewNotificationContext = {
  request_id: string;
  outcome: 'approved' | 'rejected';
  requested_min_level: number;
  requested_max_level: number;
  approved_level: number | null;
  decided_at: string;
  decision_note: string;
  adjustment_id: string | null;
  previous_level?: number | null;
};

export type NotificationTarget = {
  target_status: string;
  destination_href?: string | null;
  community_id: string | null;
  community_name: string | null;
  invitation_id: string | null;
  membership_status: string | null;
  match_event_id?: string | null;
  match_available?: boolean;
  // The store has no payload column: kind drives the heading/body and created_at
  // supplies the approval instant for registration notifications.
  kind?: string | null;
  created_at?: string | null;
  result_context?: ResultNotificationContext | null;
  level_review_context?: LevelReviewNotificationContext | null;
};
export type NotificationTargetInput = Omit<
  NotificationTarget,
  'result_context' | 'level_review_context'
> & {
  result_context?: unknown;
  level_review_context?: unknown;
};

/** Cancelled events intentionally resolve through the same safe target as open
 * events. Readability is authoritative SQL-side, never inferred from the kind. */
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const resultKinds = [
  'result_review_needed',
  'result_added',
  'result_corrected',
  'result_disputed',
  'result_confirmed',
  'result_deadline_reminder',
  'result_entry_ready',
  'result_amendment_resolved',
  'result_amendment_requested',
  'result_amendment_accepted',
  'result_amendment_rejected',
  'result_repair_queued',
  'result_repair_applied',
  'result_repair_failed'
] as const satisfies readonly ResultNotificationKind[];
const resultKindSet: ReadonlySet<string> = new Set(resultKinds);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isResultNotificationKind(value: unknown): value is ResultNotificationKind {
  return typeof value === 'string' && resultKindSet.has(value);
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function nonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function decodeSet(value: unknown, index: number): ResultNotificationSet {
  if (
    !isRecord(value) ||
    value.position !== index + 1 ||
    !nonNegativeInteger(value.team_a_games) ||
    !nonNegativeInteger(value.team_b_games) ||
    typeof value.completed !== 'boolean'
  )
    throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');
  return {
    position: value.position,
    team_a_games: value.team_a_games,
    team_b_games: value.team_b_games,
    completed: value.completed
  };
}

function decodeSets(value: unknown): ResultNotificationSet[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value) || value.length < 1 || value.length > 3)
    throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');
  return value.map(decodeSet);
}

/** Only the name and the self flag survive; any other key is dropped. */
function decodePlayer(value: unknown): ResultNotificationPlayer {
  if (
    !isRecord(value) ||
    (value.display_name !== null && typeof value.display_name !== 'string') ||
    typeof value.is_self !== 'boolean'
  )
    throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');
  return { display_name: value.display_name, is_self: value.is_self };
}

function decodeTeam(value: unknown): ResultNotificationPlayer[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value) || value.length !== 2)
    throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');
  return value.map(decodePlayer);
}

function isTeamSide(value: unknown): value is 'team_a' | 'team_b' {
  return value === 'team_a' || value === 'team_b';
}

function decodeResultDetails(row: Record<string, unknown>) {
  const callerSide = row.caller_side ?? null;
  const levelBefore = row.level_before ?? null;
  const levelAfter = row.level_after ?? null;
  const ratingPending = row.rating_pending ?? false;
  const autoConfirmed = row.auto_confirmed ?? false;
  const canSettle = row.caller_can_settle ?? false;
  const teamA = decodeTeam(row.team_a);
  const teamB = decodeTeam(row.team_b);
  if (
    (callerSide !== null && !isTeamSide(callerSide)) ||
    typeof ratingPending !== 'boolean' ||
    typeof autoConfirmed !== 'boolean' ||
    typeof canSettle !== 'boolean' ||
    (canSettle && row.notification_kind !== 'result_disputed') ||
    (levelBefore !== null && !isLevel(levelBefore)) ||
    (levelAfter !== null && !isLevel(levelAfter)) ||
    (levelBefore === null) !== (levelAfter === null) ||
    (levelAfter !== null && (row.notification_kind !== 'result_confirmed' || ratingPending)) ||
    (teamA === null) !== (teamB === null)
  )
    throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');
  return {
    sets: decodeSets(row.sets),
    team_a: teamA,
    team_b: teamB,
    caller_side: callerSide,
    level_before: levelBefore,
    level_after: levelAfter,
    rating_pending: ratingPending,
    auto_confirmed: autoConfirmed,
    caller_can_settle: canSettle
  };
}

export function decodeResultNotificationContext(value: unknown): ResultNotificationContext {
  if (!isRecord(value)) throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');
  const row = value;
  const notificationKind = row.notification_kind;
  const entryReady = row.entry_ready;
  const isCurrent = row.is_current;
  const proposalVersion = row.proposal_version;
  const currentVersion = row.current_version;
  const groupNumber = row.group_number;
  const proposalStatus = row.proposal_status;
  const currentStatus = row.current_status;
  const classification = row.classification;
  const winnerSets = row.winner_sets;
  const loserSets = row.loser_sets;
  const submittedByName = row.submitted_by_name;
  const reviewDeadline = row.review_deadline_at;
  const score = row.score;
  const venue = row.venue;
  const startsAt = row.starts_at;
  const timezone = row.timezone;
  if (
    !isResultNotificationKind(notificationKind) ||
    typeof entryReady !== 'boolean' ||
    typeof isCurrent !== 'boolean' ||
    (submittedByName !== null && typeof submittedByName !== 'string') ||
    (score !== null && typeof score !== 'string') ||
    typeof venue !== 'string' ||
    !validTimestamp(startsAt) ||
    typeof timezone !== 'string' ||
    (winnerSets !== null && !positiveInteger(winnerSets)) ||
    (loserSets !== null && !nonNegativeInteger(loserSets)) ||
    (classification !== null &&
      classification !== 'team_a' &&
      classification !== 'team_b' &&
      classification !== 'draw' &&
      classification !== 'incomplete')
  )
    throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');

  const notificationId = validateMatchUuid(row.notification_id);
  const eventId = validateMatchUuid(row.match_event_id);
  const details = decodeResultDetails(row);
  const communityId = validateMatchUuid(row.community_id);
  const proposalId = row.proposal_id === null ? null : validateMatchUuid(row.proposal_id);
  if (entryReady) {
    if (
      notificationKind !== 'result_entry_ready' ||
      !isCurrent ||
      proposalId !== null ||
      proposalVersion !== null ||
      groupNumber !== null ||
      proposalStatus !== null ||
      currentVersion !== null ||
      currentStatus !== null ||
      classification !== null ||
      winnerSets !== null ||
      loserSets !== null ||
      score !== null ||
      submittedByName !== null ||
      reviewDeadline !== null ||
      details.sets !== null ||
      details.team_a !== null ||
      details.caller_side !== null ||
      details.level_after !== null ||
      details.rating_pending
    )
      throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');
    return {
      notification_id: notificationId,
      notification_kind: notificationKind,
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
      venue,
      starts_at: startsAt,
      timezone,
      entry_ready: true,
      ...details
    };
  }

  if (
    notificationKind === 'result_entry_ready' ||
    proposalId === null ||
    !positiveInteger(proposalVersion) ||
    !positiveInteger(currentVersion) ||
    !positiveInteger(groupNumber) ||
    (proposalStatus !== 'pending' &&
      proposalStatus !== 'disputed' &&
      proposalStatus !== 'confirmed' &&
      proposalStatus !== 'superseded') ||
    (currentStatus !== 'pending' &&
      currentStatus !== 'disputed' &&
      currentStatus !== 'confirmed') ||
    typeof reviewDeadline !== 'string' ||
    !validTimestamp(reviewDeadline) ||
    classification === null ||
    isCurrent !== (proposalVersion === currentVersion) ||
    (isCurrent ? proposalStatus !== currentStatus : proposalStatus !== 'superseded')
  )
    throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');

  const teamOutcome = classification === 'team_a' || classification === 'team_b';
  if (
    (teamOutcome && (!positiveInteger(winnerSets) || !nonNegativeInteger(loserSets))) ||
    (!teamOutcome && (winnerSets !== null || loserSets !== null))
  )
    throw new Error('INVALID_NOTIFICATION_RESULT_CONTEXT');

  return {
    notification_id: notificationId,
    notification_kind: notificationKind,
    match_event_id: eventId,
    community_id: communityId,
    proposal_id: proposalId,
    proposal_version: proposalVersion,
    group_number: groupNumber,
    proposal_status: proposalStatus,
    current_version: currentVersion,
    current_status: currentStatus,
    is_current: isCurrent,
    classification,
    winner_sets: winnerSets,
    loser_sets: loserSets,
    score,
    submitted_by_name: submittedByName,
    review_deadline_at: reviewDeadline,
    venue,
    starts_at: startsAt,
    timezone,
    entry_ready: false,
    ...details
  };
}

/** Where a notification about a match leads. A place request goes to the organizer's requests. */
export function notificationMatchHref(kind: string | null | undefined, eventId: string): string {
  const match = `/matches/${encodeURIComponent(eventId)}`;
  return kind === 'match_registration_requested' ? `${match}/requests` : match;
}

export function notificationResultHref(context: ResultNotificationContext): string {
  const eventId = validateMatchUuid(context.match_event_id);
  if (context.entry_ready) return `/matches/${encodeURIComponent(eventId)}`;
  if (
    context.proposal_id === null ||
    context.proposal_version === null ||
    context.group_number === null ||
    !positiveInteger(context.proposal_version) ||
    !positiveInteger(context.group_number)
  )
    throw new Error('INVALID_NOTIFICATION_RESULT_LOCATOR');
  const proposalId = validateMatchUuid(context.proposal_id);
  if (context.caller_can_settle)
    return `/matches/${encodeURIComponent(eventId)}/results/${encodeURIComponent(proposalId)}/dispute`;
  const query = new URLSearchParams({
    result_group: String(context.group_number),
    result_proposal: proposalId,
    result_version: String(context.proposal_version)
  });
  return `/matches/${encodeURIComponent(eventId)}?${query.toString()}#result-group-${context.group_number}`;
}

/** A failed repair notice also links the community repair diagnostics; its recipients are the
 * community admins the route already authorizes. Other kinds have no diagnostics link. */
export function notificationRepairDiagnosticsHref(
  context: ResultNotificationContext
): string | null {
  if (context.notification_kind !== 'result_repair_failed') return null;
  return `/community/${encodeURIComponent(validateMatchUuid(context.community_id))}/repairs`;
}

function isLevel(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 7;
}

export function decodeLevelReviewNotificationContext(
  value: unknown
): LevelReviewNotificationContext {
  if (!isRecord(value)) throw new Error('INVALID_NOTIFICATION_LEVEL_REVIEW_CONTEXT');
  const row = value;
  const outcome = row.outcome;
  const note = row.decision_note;
  if (
    (outcome !== 'approved' && outcome !== 'rejected') ||
    !isLevel(row.requested_min_level) ||
    !isLevel(row.requested_max_level) ||
    row.requested_min_level > row.requested_max_level ||
    !validTimestamp(row.decided_at) ||
    typeof note !== 'string' ||
    note.length === 0
  )
    throw new Error('INVALID_NOTIFICATION_LEVEL_REVIEW_CONTEXT');
  const approvedLevel = row.approved_level;
  const adjustmentId = row.adjustment_id;
  const previousLevel = row.previous_level ?? null;
  if (previousLevel !== null && (outcome !== 'approved' || !isLevel(previousLevel)))
    throw new Error('INVALID_NOTIFICATION_LEVEL_REVIEW_CONTEXT');
  // An approval always carries its corrected level and adjustment event; a rejection never does.
  if (outcome === 'approved') {
    if (!isLevel(approvedLevel) || adjustmentId === null)
      throw new Error('INVALID_NOTIFICATION_LEVEL_REVIEW_CONTEXT');
  } else if (approvedLevel !== null || adjustmentId !== null) {
    throw new Error('INVALID_NOTIFICATION_LEVEL_REVIEW_CONTEXT');
  }
  return {
    request_id: validateMatchUuid(row.request_id),
    outcome,
    requested_min_level: row.requested_min_level,
    requested_max_level: row.requested_max_level,
    approved_level: outcome === 'approved' ? approvedLevel : null,
    decided_at: row.decided_at,
    decision_note: note,
    adjustment_id: outcome === 'approved' ? validateMatchUuid(adjustmentId) : null,
    previous_level: previousLevel
  };
}

export function decodeNotificationTarget(value: NotificationTargetInput): NotificationTarget {
  if (value.target_status === 'destination_available') {
    const id = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
    const path = new RegExp(
      '^/(?:players/' +
        id +
        '|(?:platform-admin/)?level-reviews/' +
        id +
        '|community/' +
        id +
        '/leagues/' +
        id +
        ')$',
      'i'
    );
    if (
      typeof value.destination_href !== 'string' ||
      !path.test(value.destination_href) ||
      value.result_context != null ||
      value.level_review_context != null
    )
      throw new Error('INVALID_NOTIFICATION_TARGET');
  } else if (value.destination_href != null) throw new Error('INVALID_NOTIFICATION_TARGET');
  if (
    value.target_status === 'match_available' &&
    (value.match_available !== true ||
      typeof value.match_event_id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.match_event_id))
  )
    throw new Error('INVALID_NOTIFICATION_TARGET');
  if (value.target_status === 'result_available') {
    if (
      value.match_available !== true ||
      typeof value.match_event_id !== 'string' ||
      !uuidPattern.test(value.match_event_id) ||
      value.result_context === null ||
      value.result_context === undefined
    )
      throw new Error('INVALID_NOTIFICATION_TARGET');
    const resultContext = decodeResultNotificationContext(value.result_context);
    if (resultContext.match_event_id !== value.match_event_id)
      throw new Error('INVALID_NOTIFICATION_TARGET');
    if (value.level_review_context !== null && value.level_review_context !== undefined)
      throw new Error('INVALID_NOTIFICATION_TARGET');
    const { level_review_context: _levelReview, ...resultTarget } = value;
    return { ...resultTarget, result_context: resultContext };
  }
  const {
    result_context: resultContext,
    level_review_context: levelReviewContext,
    ...target
  } = value;
  if (resultContext !== null && resultContext !== undefined)
    throw new Error('INVALID_NOTIFICATION_TARGET');
  if (value.target_status === 'level_review_available') {
    const context = decodeLevelReviewNotificationContext(levelReviewContext);
    const expectedKind =
      context.outcome === 'approved' ? 'level_review_approved' : 'level_review_rejected';
    if (value.kind !== expectedKind) throw new Error('INVALID_NOTIFICATION_TARGET');
    return { ...target, level_review_context: context };
  }
  if (levelReviewContext !== null && levelReviewContext !== undefined)
    throw new Error('INVALID_NOTIFICATION_TARGET');
  return target;
}

export type MatchNotificationParticipation = 'playing' | 'reserve' | 'reserve_not_playing';

export type MatchNotificationContext = {
  event_status?: string;
  match_event_id: string;
  creator_display_name: string | null;
  scheduled_at: string;
  timezone: string;
  venue: string;
  event_type: string;
  playing_count: number;
  accepted_count?: number;
  reconfirmation_required_count?: number;
  reserve_count: number;
  // Additive context count: ordinary Reserve excludes Reserve Not Playing, so a
  // notification surface can distinguish the two. Optional for older contexts.
  reserve_not_playing_count?: number;
  price_minor: number | null;
  currency: string | null;
  // Added by the PAF-5.2 context projection for registration notifications.
  requester_display_name?: string | null;
  caller_participation?: MatchNotificationParticipation | null;
  caller_accepted_order?: number | null;
  caller_roster_position?: number | null;
  /** Null means no maximum; absent in older contexts, which keep the reserve wording. */
  maximum_registrations?: number | null;
  // Only the current organizer gets these, and only for a place request.
  registration_attempt_id?: string | null;
  registration_status?: MatchNotificationRegistrationStatus | null;
  can_decide?: boolean | null;
};

export type MatchNotificationRegistrationStatus = 'pending' | 'accepted' | 'rejected' | 'closed';

type MatchNotificationAnswer = {
  registration_attempt_id: string | null;
  registration_status: MatchNotificationRegistrationStatus | null;
  can_decide: boolean | null;
};

function isRegistrationStatus(value: unknown): value is MatchNotificationRegistrationStatus {
  return value === 'pending' || value === 'accepted' || value === 'rejected' || value === 'closed';
}

/** The caller is on reserve, but their group can still be completed. */
export function waitsForGroup(context: MatchNotificationContext): boolean {
  return (
    context.event_status !== 'cancelled' &&
    context.caller_participation === 'reserve' &&
    context.maximum_registrations !== undefined &&
    waitingFor({ playing: context.playing_count, maximum: context.maximum_registrations }) ===
      'group'
  );
}

/** The kind to show: a reserve notice reads as what the caller's place has since become. */
export function notificationDisplayKind(
  kind: string,
  context: MatchNotificationContext | null | undefined
): string {
  if (kind !== 'match_registration_reserve' || !context) return kind;
  if (context.caller_participation === 'playing') return 'match_registration_joined';
  return waitsForGroup(context) ? 'match_registration_filling' : kind;
}

/** Checks the fields that can turn into an action; the rest passes through unchanged. */
export function decodeMatchNotificationContext<T extends object>(
  value: T
): Omit<T, keyof MatchNotificationAnswer> & MatchNotificationAnswer {
  const row: Partial<Record<keyof MatchNotificationAnswer, unknown>> = value;
  const attemptId = row.registration_attempt_id ?? null;
  const status = row.registration_status ?? null;
  const canDecide = row.can_decide ?? null;
  if (
    (status !== null && !isRegistrationStatus(status)) ||
    (canDecide !== null && typeof canDecide !== 'boolean') ||
    (attemptId === null) !== (status === null) ||
    (attemptId === null) !== (canDecide === null) ||
    (canDecide === true && status !== 'pending')
  )
    throw new Error('INVALID_NOTIFICATION_MATCH_CONTEXT');
  return {
    ...value,
    registration_attempt_id: attemptId === null ? null : validateMatchUuid(attemptId),
    registration_status: status,
    can_decide: canDecide
  };
}

/** Placement derives from current FIFO position, never the immutable ordinal
 * after departures. Missing position supports older notification contexts. */
export function notificationRosterPosition(context: MatchNotificationContext): number | null {
  const value =
    context.caller_roster_position === undefined
      ? context.caller_accepted_order
      : context.caller_roster_position;
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

const COMMUNITY_ENTRY_KINDS = new Set([
  'community_invitation',
  'community_membership_approved',
  'community_membership_denied'
]);

/** An invitation, an approval or a refusal: the community's own screen answers it. */
export function isCommunityEntryTarget(target: NotificationTarget): boolean {
  return (
    target.target_status === 'invitation_available' || COMMUNITY_ENTRY_KINDS.has(target.kind ?? '')
  );
}
