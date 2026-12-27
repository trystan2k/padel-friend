import type { Database } from '../../lib/supabase/database.types';

type EventType = Database['public']['Enums']['match_event_type'];

/** The Matches tabs' URL state. Filters apply to Available; the community applies to every tab. */
export type MatchesSearch = {
  community?: string;
  level?: true;
  today?: true;
  type?: EventType;
};

/** The choice one list was read with, in the arguments of `listMatchEvents`. */
export type MatchListFilters = {
  community_id: string | null;
  my_level: boolean;
  today: boolean;
  event_type: EventType | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Unknown keys and values are dropped, so they can never reach a reader. */
export function parseMatchesSearch(search: Record<string, unknown>): MatchesSearch {
  const { community, level, today, type } = search;
  return {
    ...(typeof community === 'string' && uuid.test(community)
      ? { community: community.toLowerCase() }
      : {}),
    ...(level === true ? { level } : {}),
    ...(today === true ? { today } : {}),
    ...(type === 'friendly' || type === 'competitive' ? { type } : {})
  };
}

export function filtersOf(search: MatchesSearch): MatchListFilters {
  return {
    community_id: search.community ?? null,
    my_level: search.level === true,
    today: search.today === true,
    event_type: search.type ?? null
  };
}

export function searchOf(filters: MatchListFilters): MatchesSearch {
  return {
    ...(filters.community_id ? { community: filters.community_id } : {}),
    ...(filters.my_level ? { level: true } : {}),
    ...(filters.today ? { today: true } : {}),
    ...(filters.event_type ? { type: filters.event_type } : {})
  };
}

/** Equal for equal choices, whatever the key order. */
export function searchKey(search: MatchesSearch): string {
  return JSON.stringify(filtersOf(search));
}
