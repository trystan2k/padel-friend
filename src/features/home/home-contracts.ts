import type { CommunityTimezone } from '../community/community-settings';
import type { MyCommunity } from '../community/my-communities';
import type { LeagueEndMode } from '../leagues/league-contracts';
import type { MatchCallerBadge, MatchEventRpcListRow } from '../matches/match-contracts';
import type { ResultSetRow } from '../matches/match-result-model';
import type { RatingProgressPoint } from '../player/rating-contracts';

/** Independent section outcome: a failed read is never reported as empty or zero. */
export type HomeSection<T> =
  | { status: 'ok'; value: T }
  | { status: 'empty' }
  | { status: 'unavailable' }
  | { status: 'error' };

export type HomeCommunity = { id: string; name: string };

/** `unavailable` is a requested community the caller cannot use; its name is never exposed. */
export type HomeSelection = {
  selectedId: string | null;
  requestedUnavailable: boolean;
};

export type HomeMatchCard = {
  event_id: string;
  venue_name: string;
  starts_at: string;
  timezone: string;
  community_name: string;
  caller_badge: MatchCallerBadge | null;
  playing_count: number;
  more_needed: number;
  competition_status: 'ranked' | 'unranked' | null;
};

export type HomeLineUpPlayer = {
  display_name: string | null;
  level: number | null;
  is_provisional: boolean;
  is_self: boolean;
  pair: 'team_a' | 'team_b' | null;
};

/** The caller's own place in the next match. `unavailable` is a failed read, not an empty group. */
export type HomeLineUp =
  /** Always exactly four players. */
  | { status: 'playing'; group: number; players: HomeLineUpPlayer[] }
  | { status: 'reserve'; position: number }
  /** Still in the reserve when registration closed: no longer queued. */
  | { status: 'not_playing' }
  | { status: 'not_registered' }
  | { status: 'unavailable' };

export type HomeNextMatch = HomeMatchCard &
  Pick<
    MatchEventRpcListRow,
    | 'duration_minutes'
    | 'court_notes'
    | 'maps_url'
    | 'group_count'
    | 'maximum_registrations'
    | 'accepted_count'
    | 'reserve_count'
    | 'event_type'
  > & { line_up: HomeLineUp };

/** `available` is null when the open matches could not be read: unknown, not empty. */
export type HomeMatches = { next: HomeNextMatch | null; available: HomeMatchCard[] | null };

/**
 * Open matches at the caller's level that have a free place, beyond the listed two. `exact` is
 * false when the bounded search stopped before the last open match.
 */
export type HomeOpenMatches = { count: number; exact: boolean };

/** An open match at the caller's level. `seats` is null when no group is filling. */
export type HomePlace = Pick<
  HomeMatchCard,
  'event_id' | 'venue_name' | 'starts_at' | 'timezone'
> & { seats: { kind: 'places_left' | 'more_to_play'; count: number } | null };

export type HomeActionKind =
  | 'result_review'
  | 'reconfirmation'
  | 'organizer_requests'
  | 'group_filling'
  | 'reserve_standby';

export type HomeAction = {
  kind: HomeActionKind;
  event_id: string;
  venue_name: string;
  starts_at: string;
  timezone: string;
  /** Pending requests for organizer_requests, groups awaiting the caller for result_review. */
  count: number | null;
  /** Only for a result_review with exactly one result awaiting the caller. */
  review: HomeReviewDetail | null;
  /** Earliest review deadline, only for result_review. */
  deadline_at: string | null;
};

export type HomeReviewDetail = { sets: ResultSetRow[]; submitter_name: string | null };

/** The caller's own recent rating history. */
export type HomeLevelTrend = {
  points: RatingProgressPoint[];
  sampled: boolean;
  /** Level change of the newest rated match, null when the first history page has none. */
  last_delta: number | null;
};

/** `partial` means a source read failed, so the list may be incomplete. */
export type HomeActions = { items: HomeAction[]; partial: boolean };

export type HomeRankMovement =
  | { state: 'up' | 'down'; places: number }
  | { state: 'same' }
  | { state: 'new' };

export type HomeSkillRank = {
  status: 'ranked' | 'unrated' | 'not_member';
  position: number | null;
  rankedMembers: number | null;
  movement: HomeRankMovement | null;
};

export type HomeLeagueRow = {
  display_name: string | null;
  position: number;
  wins: number;
  losses: number;
  isSelf: boolean;
};

export type HomeLeagueStanding = HomeLeagueRow & {
  matches: number;
  draws: number;
  sets_won: number;
  sets_lost: number;
  set_differential: number;
};

/** What the Ranking tab shows of the same League; Home itself renders none of it. */
export type HomeLeagueDetail = {
  timezone: CommunityTimezone;
  start_date: string;
  end_date: string | null;
  end_mode: LeagueEndMode;
  participants: number;
  self: HomeLeagueStanding | null;
  /** The nearest player above and below the caller, and one sharing the caller's place. */
  ahead: HomeLeagueStanding | null;
  behind: HomeLeagueStanding | null;
  tied: HomeLeagueStanding | null;
};

export type HomeLeagueRank = {
  /** Always read by the server; optional so that Home's own views need none of it. */
  detail?: HomeLeagueDetail;
  league_id: string;
  name: string;
  /** Number of active Leagues in the community; the shown one is the deterministic first. */
  activeCount: number;
  /** False when the League list was truncated, so more active Leagues may exist. */
  activeCountExact: boolean;
  top: HomeLeagueRow[];
  self: HomeLeagueRow | null;
  movement: HomeRankMovement | null;
};

/** Skill rank and League are independent reads: one failing never hides or fakes the other. */
export type HomeRanking = {
  skill: HomeSection<HomeSkillRank>;
  league: HomeSection<HomeLeagueRank>;
};

export type HomeActivity =
  | {
      kind: 'rating';
      at: string;
      scope: 'global';
      event_id: string;
      delta: number;
      level: number;
      reliability: number;
    }
  | {
      kind: 'adjustment';
      at: string;
      scope: 'global';
      level: number;
      reliability: number;
    }
  | {
      kind: 'rank';
      at: string;
      scope: 'community';
      position: number;
      previous: number | null;
    };

export type HomeData = {
  /** Server instant every time-relative section was computed against. */
  asOf: string;
  communities: HomeSection<HomeCommunity[]>;
  /** For the switcher: also requests and invitations. Null when it could not be read. */
  my_communities: MyCommunity[] | null;
  selection: HomeSelection;
  matches: HomeSection<HomeMatches>;
  actions: HomeSection<HomeActions>;
  ranking: HomeSection<HomeRanking>;
  activity: HomeSection<HomeActivity[]>;
  /** The selected community's effective timezone, null when unknown. */
  timezone: string | null;
  /** `unavailable` when there is a next match. */
  places: HomeSection<HomePlace[]>;
  /** Null unless `places` was read and lists something. */
  open_matches: HomeOpenMatches | null;
  /** Read only when there is no next match and no open place; null when unknown or private. */
  member_count: number | null;
  /** Account-wide unread count, null when unknown. */
  unread: number | null;
};
