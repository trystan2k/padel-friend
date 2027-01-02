import type { Database } from '../../lib/supabase/database.types';

type Enums = Database['public']['Enums'];
type Role = Enums['community_member_role'];

/** A community that concerns the player: a membership, a pending request or an open invitation. */
export type MyCommunity = {
  id: string;
  name: string;
} & (
  | {
      relation: 'member';
      role: Role;
      member_count: number;
      /** Null when the player is not an admin of it. */
      pending_count: number | null;
    }
  | {
      relation: 'requested';
      since: string;
      /** Whole days since the request, by the server's clock. */
      days_ago: number;
    }
  | {
      relation: 'invited';
      /** Null for a withdrawn or deleted account. */
      inviter_name: string | null;
      since: string;
      expires_at: string;
    }
);

/** What an active member reads about one community. */
export type CommunityOverviewFacts = {
  name: string;
  description: string | null;
  city_label: string | null;
  visibility: Enums['community_visibility'];
  join_policy: Enums['community_join_policy'];
  role: Role;
  member_count: number;
  /** Current members who played a confirmed result in the last seven days. */
  active_this_week: number;
  /** The matches the Available list shows. */
  upcoming_count: number;
  /** Null when the player is not an admin. */
  pending_count: number | null;
};

function unreadable(): never {
  throw new Error('UNREADABLE_RESPONSE');
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) unreadable();
  return Object.fromEntries(Object.entries(value));
}

const text = (value: unknown) => (typeof value === 'string' ? value : unreadable());
const optionalText = (value: unknown) => (value === null ? null : text(value));
const count = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : unreadable();
const optionalCount = (value: unknown) => (value === null ? null : count(value));
const role = (value: unknown): Role =>
  value === 'admin' || value === 'member' ? value : unreadable();

const daysSince = (since: string, now: number) => {
  const days = Math.floor((now - Date.parse(since)) / 86_400_000);
  return Number.isFinite(days) ? Math.max(0, days) : 0;
};

function decodeMyCommunity(value: unknown, now: number): MyCommunity {
  const row = record(value);
  const base = { id: text(row.community_id), name: text(row.name) };
  switch (row.relation) {
    case 'member':
      return {
        ...base,
        relation: 'member',
        role: role(row.role),
        member_count: count(row.member_count),
        pending_count: optionalCount(row.pending_count)
      };
    case 'requested': {
      const since = text(row.since);
      return { ...base, relation: 'requested', since, days_ago: daysSince(since, now) };
    }
    case 'invited':
      return {
        ...base,
        relation: 'invited',
        inviter_name: optionalText(row.inviter_name),
        since: text(row.since),
        expires_at: text(row.expires_at)
      };
    default:
      return unreadable();
  }
}

/** Keeps the server's order. */
export function decodeMyCommunities(value: unknown, now = Date.now()): MyCommunity[] {
  return Array.isArray(value) ? value.map((row) => decodeMyCommunity(row, now)) : unreadable();
}

export function decodeCommunityOverview(value: unknown): CommunityOverviewFacts {
  const row = record(value);
  const { visibility, join_policy } = row;
  if (visibility !== 'public' && visibility !== 'private') unreadable();
  if (join_policy !== 'instant' && join_policy !== 'admin_approval') unreadable();
  return {
    name: text(row.name),
    description: optionalText(row.description),
    city_label: optionalText(row.city_label),
    visibility,
    join_policy,
    role: role(row.role),
    member_count: count(row.member_count),
    active_this_week: count(row.active_this_week),
    upcoming_count: count(row.upcoming_count),
    pending_count: optionalCount(row.pending_count)
  };
}
