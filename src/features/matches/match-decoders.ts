import type {
  MatchCreationOptions,
  MatchEventDetail,
  MatchEventRpcDetail,
  MatchEventRpcListRow,
  MatchInvitee,
  MatchLeagueOption,
  MatchLeagueOptions,
  MatchEventResultSummary
} from './match-contracts';
import { matchCallerBadge, matchResultResolution } from './match-model';

type ObjectValue = Record<string, unknown>;
const fail = (): never => {
  throw new Error('INVALID_MATCH_RESPONSE');
};
function object(value: unknown): ObjectValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fail();
  return Object.fromEntries(Object.entries(value));
}
function exactObject(value: unknown, keys: readonly string[]): ObjectValue {
  const row = object(value);
  if (Object.keys(row).length !== keys.length || keys.some((key) => !Object.hasOwn(row, key)))
    return fail();
  return row;
}
function required<T>(data: ObjectValue, key: string, decode: (value: unknown) => T): T {
  if (!Object.hasOwn(data, key)) return fail();
  return decode(data[key]);
}
function text(value: unknown): string {
  return typeof value === 'string' ? value : fail();
}
function nonEmptyText(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : fail();
}
function nullableText(value: unknown): string | null {
  return value === null ? null : text(value);
}
/** Null is the no-photo contract: media detached from a departed account. */
function nullableNonEmptyText(value: unknown): string | null {
  return value === null ? null : nonEmptyText(value);
}
function boolean(value: unknown): boolean {
  return typeof value === 'boolean' ? value : fail();
}
function safeNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fail();
}
function nullableNumber(value: unknown): number | null {
  return value === null ? null : safeNumber(value);
}
function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : fail();
}
function timestamp(value: unknown): string {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) &&
    Number.isFinite(Date.parse(value))
    ? value
    : fail();
}
function timeZone(value: unknown): string {
  if (typeof value !== 'string' || !value) return fail();
  try {
    const formatter = new Intl.DateTimeFormat('en', { timeZone: value });
    formatter.resolvedOptions();
    return value;
  } catch {
    return fail();
  }
}
function enumValue<T extends string>(value: unknown, values: readonly T[]): T {
  const matched =
    typeof value === 'string' ? values.find((candidate) => candidate === value) : undefined;
  return matched ?? fail();
}
const eventTypes = ['friendly', 'competitive'] as const;
const visibilities = ['community_open', 'invite_only'] as const;
const teamModes = ['PREDEFINED_TEAMS', 'POST_MATCH_TEAMS'] as const;
const eligibility = [
  'creator',
  'member',
  'out_of_range',
  'nonmember',
  'ranked_members_only'
] as const;
const participations = [
  'playing',
  'reserve',
  'reserve_not_playing',
  'reconfirmation_required'
] as const;
const invitationStatuses = ['pending', 'accepted', 'declined', 'expired', 'cancelled'] as const;
const competitionStatuses = ['ranked', 'unranked'] as const;
const currencies = ['BRL', 'USD', 'EUR'] as const;

function decodeResultSummary(value: unknown): MatchEventResultSummary {
  const row = exactObject(value, [
    'expected_group_count',
    'confirmed_group_count',
    'pending_group_count',
    'disputed_group_count',
    'unsubmitted_group_count',
    'incomplete_result_group_count',
    'results_roster_frozen',
    'result_resolution'
  ]);
  const summary = {
    expected_group_count: required(row, 'expected_group_count', count),
    confirmed_group_count: required(row, 'confirmed_group_count', count),
    pending_group_count: required(row, 'pending_group_count', count),
    disputed_group_count: required(row, 'disputed_group_count', count),
    unsubmitted_group_count: required(row, 'unsubmitted_group_count', count),
    incomplete_result_group_count: required(row, 'incomplete_result_group_count', count),
    results_roster_frozen: required(row, 'results_roster_frozen', boolean),
    result_resolution: required(
      row,
      'result_resolution',
      (entry) => matchResultResolution(entry) ?? fail()
    )
  };
  const resolvedGroups =
    summary.confirmed_group_count +
    summary.pending_group_count +
    summary.disputed_group_count +
    summary.unsubmitted_group_count;
  const expectedResolution =
    summary.expected_group_count > 0 &&
    summary.confirmed_group_count === summary.expected_group_count
      ? 'completed'
      : summary.confirmed_group_count > 0
        ? 'partially_resolved'
        : 'awaiting_results';
  if (
    resolvedGroups !== summary.expected_group_count ||
    summary.incomplete_result_group_count > summary.confirmed_group_count ||
    (!summary.results_roster_frozen && summary.expected_group_count !== 0) ||
    summary.result_resolution !== expectedResolution
  )
    return fail();
  return summary;
}

function decodeCallerInvitation(value: unknown) {
  const row = object(value);
  return {
    id: required(row, 'id', nonEmptyText),
    effective_status: required(row, 'effective_status', (entry) =>
      enumValue(entry, invitationStatuses)
    ),
    expires_at: required(row, 'expires_at', timestamp),
    inviter_name: required(row, 'inviter_name', nullableText)
  };
}

function decodeProjection(value: unknown) {
  const row = object(value);
  const badgeValue = required(row, 'caller_badge', (entry) => entry);
  const nullableField = <T>(key: string, decoder: (entry: unknown) => T) =>
    required(row, key, (entry) => (entry === null ? null : decoder(entry)));
  // Caller details are additive: a payload without them reads as null.
  const addedField = <T>(key: string, decoder: (entry: unknown) => T) =>
    row[key] === undefined || row[key] === null ? null : decoder(row[key]);
  return {
    event_id: required(row, 'event_id', nonEmptyText),
    status: required(row, 'status', (entry) => enumValue(entry, ['open', 'cancelled'] as const)),
    community_id: required(row, 'community_id', nonEmptyText),
    community_name: required(row, 'community_name', text),
    creator_id: required(row, 'creator_id', nonEmptyText),
    creator_name: nullableField('creator_name', text),
    creator_level: nullableField('creator_level', safeNumber),
    competition_status: nullableField('competition_status', (entry) =>
      enumValue(entry, competitionStatuses)
    ),
    league_id: nullableField('league_id', nonEmptyText),
    league_name: nullableField('league_name', text),
    // Additive League window (League-local calendar days); absent in pre-U3 payloads.
    ...(row.league_start_date === undefined
      ? {}
      : {
          league_start_date: nullableField('league_start_date', text),
          league_end_date: nullableField('league_end_date', text)
        }),
    starts_at: required(row, 'starts_at', timestamp),
    timezone: required(row, 'timezone', timeZone),
    event_type: required(row, 'event_type', (entry) => enumValue(entry, eventTypes)),
    visibility: required(row, 'visibility', (entry) => enumValue(entry, visibilities)),
    team_assignment_mode: required(row, 'team_assignment_mode', (entry) =>
      enumValue(entry, teamModes)
    ),
    venue_name: required(row, 'venue_name', text),
    maps_url: required(row, 'maps_url', text),
    court_notes: nullableField('court_notes', text),
    duration_minutes: nullableField('duration_minutes', count),
    notes: nullableField('notes', text),
    court_booked: required(row, 'court_booked', boolean),
    restriction_enabled: required(row, 'restriction_enabled', boolean),
    min_level: nullableField('min_level', safeNumber),
    max_level: nullableField('max_level', safeNumber),
    price_minor: nullableField('price_minor', count),
    currency: nullableField('currency', (entry) => enumValue(entry, currencies)),
    payment_note: nullableField('payment_note', text),
    maximum_registrations: nullableField('maximum_registrations', count),
    registration_cutoff_at: required(row, 'registration_cutoff_at', timestamp),
    accepted_count: required(row, 'accepted_count', count),
    reconfirmation_required_count:
      row.reconfirmation_required_count === undefined
        ? 0
        : count(row.reconfirmation_required_count),
    reconfirmation_generation:
      row.reconfirmation_generation === undefined ? 0 : count(row.reconfirmation_generation),
    playing_count: required(row, 'playing_count', count),
    reserve_count: required(row, 'reserve_count', count),
    reserve_not_playing_count: required(row, 'reserve_not_playing_count', count),
    group_count: required(row, 'group_count', count),
    more_needed: required(row, 'more_needed', count),
    caller_badge: matchCallerBadge(badgeValue),
    caller_is_invited: required(row, 'caller_is_invited', boolean),
    caller_eligibility: nullableField('caller_eligibility', (entry) =>
      enumValue(entry, eligibility)
    ),
    caller_requires_approval: required(row, 'caller_requires_approval', boolean),
    caller_participation: addedField('caller_participation', (entry) =>
      enumValue(entry, participations)
    ),
    caller_group_number: addedField('caller_group_number', count),
    caller_reserve_position: addedField('caller_reserve_position', count),
    caller_invitation: addedField('caller_invitation', decodeCallerInvitation),
    is_past: required(row, 'is_past', boolean),
    registration_open: required(row, 'registration_open', boolean),
    result_summary: required(row, 'result_summary', decodeResultSummary)
  };
}

export function decodeMatchCreationOptions(value: unknown): MatchCreationOptions {
  const data = object(value);
  const communitiesValue = required(data, 'communities', (entry) => entry);
  const venuesValue = required(data, 'saved_venues', (entry) => entry);
  if (!Array.isArray(communitiesValue) || !Array.isArray(venuesValue)) return fail();
  const communities = communitiesValue.map((entry) => {
    const row = object(entry);
    return {
      id: required(row, 'id', nonEmptyText),
      name: required(row, 'name', text),
      timezone: required(row, 'timezone', (zone) => (zone === null ? null : timeZone(zone))),
      currency: required(row, 'currency', nonEmptyText)
    };
  });
  const saved_venues = venuesValue.map((entry) => {
    const row = object(entry);
    return {
      id: required(row, 'id', nonEmptyText),
      name: required(row, 'name', text),
      maps_url: required(row, 'maps_url', nullableText),
      photo_path: required(row, 'photo_path', nullableText)
    };
  });
  const levelValue = required(data, 'level_defaults', (entry) => entry);
  const level_defaults =
    levelValue === null
      ? null
      : (() => {
          const level = object(levelValue);
          return {
            min: required(level, 'min', nullableNumber),
            max: required(level, 'max', nullableNumber),
            level: required(level, 'level', nullableNumber)
          };
        })();
  return { communities, saved_venues, level_defaults };
}

function decodeLeagueOption(value: unknown): MatchLeagueOption {
  const row = exactObject(value, [
    'id',
    'name',
    'status',
    'end_mode',
    'timezone',
    'start_at',
    'end_at',
    'start_date',
    'end_date'
  ]);
  const option = {
    id: required(row, 'id', nonEmptyText),
    name: required(row, 'name', nonEmptyText),
    status: required(row, 'status', (entry) => enumValue(entry, ['upcoming', 'active'] as const)),
    end_mode: required(row, 'end_mode', (entry) =>
      enumValue(entry, ['fixed_date', 'manual'] as const)
    ),
    timezone: required(row, 'timezone', timeZone),
    start_at: required(row, 'start_at', timestamp),
    end_at: required(row, 'end_at', (entry) => (entry === null ? null : timestamp(entry))),
    start_date: required(row, 'start_date', nonEmptyText),
    end_date: required(row, 'end_date', nullableText)
  };
  // A Manual League has no scheduled end; a Fixed League always has one.
  if ((option.end_mode === 'manual') !== (option.end_at === null && option.end_date === null))
    return fail();
  return option;
}

export function decodeMatchLeagueOptions(value: unknown): MatchLeagueOptions {
  const data = exactObject(value, ['starts_at', 'leagues']);
  const leagues = required(data, 'leagues', (entry) => (Array.isArray(entry) ? entry : fail()));
  return {
    starts_at: required(data, 'starts_at', timestamp),
    leagues: leagues.map(decodeLeagueOption)
  };
}

export function decodeMatchInvitees(value: unknown): MatchInvitee[] {
  if (!Array.isArray(value)) return fail();
  return value.map((entry) => {
    const row = object(entry);
    return {
      user_id: required(row, 'user_id', nonEmptyText),
      display_name: required(row, 'display_name', text)
    };
  });
}

export function decodeMatchRpcDetail(value: unknown): MatchEventRpcDetail {
  const row = object(value);
  return {
    ...decodeProjection(row),
    // Additive: a database without the field reads as null.
    venue_address:
      row.venue_address === undefined ? null : required(row, 'venue_address', nullableText),
    photo_path: required(row, 'photo_path', nullableNonEmptyText),
    as_of: required(row, 'as_of', timestamp)
  };
}

export function decodeMatchRpcListRows(value: unknown): MatchEventRpcListRow[] {
  if (!Array.isArray(value)) return fail();
  return value.map((entry) => {
    const row = object(entry);
    return {
      ...decodeProjection(row),
      photo_path: required(row, 'photo_path', nullableNonEmptyText),
      as_of: required(row, 'as_of', timestamp),
      cursor: required(row, 'cursor', nonEmptyText)
    };
  });
}

export function signedMatchDetail(
  raw: MatchEventRpcDetail,
  photo_url: string | null
): MatchEventDetail {
  const { photo_path: _photoPath, ...projection } = raw;
  return { ...projection, photo_url };
}
