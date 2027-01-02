import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readRatingHistory: vi.fn<() => Promise<unknown>>(),
  readPlayerRankHistory: vi.fn<(client: unknown, input: unknown) => Promise<unknown>>()
}));
vi.mock('../src/features/player/rating.server', () => ({
  readRatingHistory: mocks.readRatingHistory
}));
vi.mock('../src/features/statistics/statistics-player.server', () => ({
  readPlayerRankHistory: mocks.readPlayerRankHistory
}));
vi.mock('../src/features/leagues/league-decoders', () => ({
  decodeLeagueList: (value: unknown) => value
}));
vi.mock('../src/features/leagues/league-standings-decoders', () => ({
  decodeLeagueStandings: (value: unknown) => value
}));

import { readHome } from '../src/features/home/home.server';
import { makeMatchCreationOptions, makeMatchRpcListRow } from './helpers/match-fixtures';
import { resultProposal } from './helpers/match-result-fixtures';
import { observed } from './helpers/observed';
import { recordFailure } from '../src/lib/diagnostics.server';

const USER = '00000000-0000-4000-8000-0000000000a1';
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const EVENT_1 = '00000000-0000-4000-8000-0000000000e1';
const EVENT_2 = '00000000-0000-4000-8000-0000000000e2';

type Reply = { data: unknown; error: { code?: string; message?: string } | null };
type Rpc = Record<string, (args: Record<string, unknown>) => Reply>;

type Row = Record<string, string>;

function fakeClient(options: {
  memberships?: Reply;
  communities?: Reply;
  /** Row-level datasets honour limit, range and in() like PostgREST, unlike a canned reply. */
  membershipRows?: Row[];
  communityRows?: Row[];
  rpc?: Rpc;
}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const tables: Record<string, Reply> = {
    community_members: options.memberships ?? {
      data: [{ community_id: A }, { community_id: B }],
      error: null
    },
    communities: options.communities ?? {
      data: [
        { id: B, name: 'Beta' },
        { id: A, name: 'Alpha' }
      ],
      error: null
    }
  };
  const datasets: Record<string, Row[] | undefined> = {
    community_members: options.membershipRows,
    communities: options.communityRows
  };
  const rpc: Rpc = {
    count_my_unread_notifications: () => ({ data: 4, error: null }),
    list_my_communities: () => ({ data: [], error: null }),
    list_match_events: () => ({ data: [], error: null }),
    list_match_event_registration_requests: () => ({ data: [], error: null }),
    list_leagues: () => ({ data: { leagues: [], truncated: false }, error: null }),
    get_match_creation_options: () => ({
      data: makeMatchCreationOptions({
        communities: [{ id: A, name: 'Alpha', timezone: 'Europe/Lisbon', currency: 'EUR' }]
      }),
      error: null
    }),
    public_community_discovery: () => ({ data: { id: A, member_count: 12 }, error: null }),
    ...options.rpc
  };
  const client = {
    from(table: string) {
      const builder: Record<string, unknown> = {};
      let window: [number, number] | null = null;
      let ids: string[] | null = null;
      for (const method of ['select', 'eq', 'is', 'lte', 'order']) builder[method] = () => builder;
      builder.limit = (count: number) => {
        window = [0, count - 1];
        return builder;
      };
      builder.range = (from: number, to: number) => {
        window = [from, to];
        return builder;
      };
      builder.in = (_column: string, values: string[]) => {
        ids = values;
        return builder;
      };
      builder.then = (resolve: (value: Reply) => unknown) => {
        const rows = datasets[table];
        if (!rows) return resolve(tables[table]!);
        const matched = ids ? rows.filter((row) => ids!.includes(row.id ?? '')) : rows;
        const [from, to] = window ?? [0, matched.length - 1];
        return resolve({ data: matched.slice(from, to + 1), error: null });
      };
      return builder;
    },
    rpc(name: string, args: Record<string, unknown> = {}) {
      calls.push({ name, args });
      const reply = Promise.resolve((rpc[name] ?? (() => ({ data: null, error: null })))(args));
      // `public_community_discovery` is narrowed with PostgREST filters before it is awaited.
      return Object.assign(reply, { eq: () => ({ maybeSingle: () => reply }) });
    }
  };
  // Structural test double of the Supabase client: only the calls Home makes are implemented.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { client: client as never, calls };
}

const listBy =
  (byEntry: Record<string, unknown[]>) =>
  (args: Record<string, unknown>): Reply => ({
    data: byEntry[String(args.p_entry)] ?? [],
    error: null
  });

/** Serves one list entry by cursor pages exactly like list_match_events (ascending, keyset). */
const paged =
  (rows: ReturnType<typeof makeMatchRpcListRow>[]) =>
  (args: Record<string, unknown>): Reply => {
    const start = args.p_cursor ? rows.findIndex((row) => row.cursor === args.p_cursor) + 1 : 0;
    return { data: rows.slice(start, start + Number(args.p_limit)), error: null };
  };

const upcomingRow = (index: number, overrides: Partial<ReturnType<typeof makeMatchRpcListRow>>) =>
  makeMatchRpcListRow({
    event_id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    cursor: `cursor-${String(index).padStart(4, '0')}`,
    starts_at: new Date(Date.UTC(2099, 0, 1, 0, index)).toISOString(),
    is_past: false,
    ...overrides
  });

beforeEach(() => {
  mocks.readRatingHistory.mockReset();
  mocks.readRatingHistory.mockResolvedValue({ status: 'ok', value: { items: [] } });
  mocks.readPlayerRankHistory.mockReset();
  mocks.readPlayerRankHistory.mockResolvedValue({
    status: 'ok',
    value: { transitions: [], leaguePositions: [], truncated: false }
  });
});

describe('readHome', () => {
  it('starts scoped readers without waiting for unrelated rating activity', async () => {
    let finish!: (value: unknown) => void;
    mocks.readRatingHistory.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const { client, calls } = fakeClient({});
    const pending = readHome(client, USER, { community_id: A });
    await vi.waitFor(() =>
      expect(calls.some(({ name }) => name === 'list_match_events')).toBe(true)
    );
    finish({ status: 'ok', value: { items: [] } });
    expect((await pending).unread).toBe(4);
  });

  it('reports zero memberships as empty and leaves community sections unavailable', async () => {
    const { client, calls } = fakeClient({ memberships: { data: [], error: null } });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.communities).toEqual({ status: 'empty' });
    expect(home.selection).toEqual({ selectedId: null, requestedUnavailable: true });
    expect(home.matches).toEqual({ status: 'unavailable' });
    expect(home.actions).toEqual({ status: 'unavailable' });
    expect(home.ranking).toEqual({ status: 'unavailable' });
    expect(home.activity).toEqual({ status: 'empty' });
    expect(home.unread).toBe(4);
    expect(calls.some(({ name }) => name === 'list_match_events')).toBe(false);
  });

  it('defaults to the first membership and scopes every read to it at one instant', async () => {
    const { client, calls } = fakeClient({});
    const home = await readHome(client, USER, { community_id: null });
    expect(home.selection).toEqual({ selectedId: A, requestedUnavailable: false });
    const scoped = calls.filter(({ name }) => name === 'list_match_events');
    expect(
      scoped.map(({ args }) => args.p_entry).sort((a, b) => String(a).localeCompare(String(b)))
    ).toEqual(['available', 'my', 'past']);
    expect(new Set(scoped.map(({ args }) => args.p_community_id))).toEqual(new Set([A]));
    expect(new Set(scoped.map(({ args }) => args.p_as_of))).toEqual(new Set([home.asOf]));
    expect(mocks.readPlayerRankHistory).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ playerId: USER, communityId: A })
    );
  });

  it('falls back from a revoked selection and never queries the requested community', async () => {
    const { client, calls } = fakeClient({});
    const requested = '00000000-0000-4000-8000-0000000000ff';
    const home = await readHome(client, USER, { community_id: requested });
    expect(home.selection).toEqual({ selectedId: A, requestedUnavailable: true });
    expect(JSON.stringify(calls)).not.toContain(requested);
    expect(JSON.stringify(home)).not.toContain(requested);
  });

  it('picks the nearest upcoming match by instant with a stable id tie-break', async () => {
    const at = '2099-06-01T14:00:00.000Z';
    const rows = [
      makeMatchRpcListRow({ event_id: EVENT_2, starts_at: at, is_past: false }),
      makeMatchRpcListRow({ event_id: EVENT_1, starts_at: at, is_past: false })
    ];
    const { client } = fakeClient({ rpc: { list_match_events: listBy({ my: rows }) } });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.matches).toMatchObject({
      status: 'ok',
      value: { next: { event_id: EVENT_1 }, available: [] }
    });
  });

  it('keeps independent sections when one optional read fails, never faking success', async () => {
    const { client } = fakeClient({
      rpc: {
        list_match_events: (args) =>
          args.p_entry === 'available'
            ? { data: null, error: { message: 'boom' } }
            : { data: [], error: null },
        list_leagues: () => ({ data: null, error: { message: 'boom' } })
      }
    });
    mocks.readRatingHistory.mockResolvedValue({ status: 'error', code: 'unavailable' });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.matches).toEqual({ status: 'error' });
    expect(home.actions).toEqual({ status: 'empty' });
    expect(home.activity).toEqual({ status: 'error' });
    expect(home.ranking).toMatchObject({
      status: 'ok',
      value: { skill: { status: 'empty' }, league: { status: 'error' } }
    });
  });

  it.each([
    ['a time zone payload it cannot decode', 'get_match_creation_options', {}],
    ['an unread count it cannot read', 'count_my_unread_notifications', 'four']
  ])('notes %s and answers as before', async (_name, rpcName, data) => {
    const options = { rpc: { [rpcName]: () => ({ data, error: null }) } };
    const plain = await readHome(fakeClient(options).client, USER, { community_id: A });
    const { value, lines } = await observed(() =>
      readHome(fakeClient(options).client, USER, { community_id: A })
    );
    expect(value).toEqual({ ...plain, asOf: value.asOf });
    expect(lines).toMatchObject([{ operation: 'testOperation', code: 'PARTIAL' }]);
  });

  it('flags a partial action list when an organizer request read fails', async () => {
    const mine = makeMatchRpcListRow({
      event_id: EVENT_1,
      caller_badge: 'creator',
      starts_at: '2099-01-01T10:00:00.000Z',
      is_past: false
    });
    const { client } = fakeClient({
      rpc: {
        list_match_events: listBy({ my: [mine] }),
        list_match_event_registration_requests: () => ({ data: null, error: { message: 'boom' } })
      }
    });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.actions).toEqual({ status: 'ok', value: { items: [], partial: true } });
  });

  describe('result review action', () => {
    const pastRow = (eventId: string) =>
      makeMatchRpcListRow({
        event_id: eventId,
        caller_badge: 'playing',
        is_past: true,
        status: 'open',
        result_summary: {
          ...makeMatchRpcListRow().result_summary,
          expected_group_count: 1,
          pending_group_count: 1,
          results_roster_frozen: true
        }
      });
    const readWith = async (
      proposals: Record<string, unknown[]>,
      rows = [pastRow(EVENT_1), pastRow(EVENT_2)]
    ) => {
      const { client, calls } = fakeClient({
        rpc: {
          list_match_events: listBy({ past: rows }),
          get_match_event_result_proposals: (args) => ({
            data: proposals[String(args.p_match_event_id)] ?? [],
            error: null
          })
        }
      });
      const home = await readHome(client, USER, { community_id: A });
      return { home, calls };
    };

    it('searches the 50 newest past events, as Past does', async () => {
      const { calls } = await readWith({});
      expect(
        calls
          .filter(({ name, args }) => name === 'list_match_events' && args.p_entry === 'past')
          .map(({ args }) => args.p_limit)
      ).toEqual([50]);
    });

    it('turns the score around for a caller on team B', async () => {
      const [first, second] = resultProposal.teams.team_b;
      const { home } = await readWith({
        [EVENT_1]: [
          {
            ...resultProposal,
            can_approve: true,
            teams: {
              ...resultProposal.teams,
              team_b: [{ ...first!, user_id: USER }, second!]
            }
          }
        ]
      });
      const items = home.actions.status === 'ok' ? home.actions.value.items : [];
      expect(items[0]?.review?.sets).toEqual([
        { position: 1, team_a_games: 4, team_b_games: 6, completed: true }
      ]);
    });

    it('shows the action only for events where the caller can approve or reject', async () => {
      const { home } = await readWith({
        [EVENT_1]: [{ ...resultProposal, can_approve: true, can_reject: true }],
        [EVENT_2]: [{ ...resultProposal, can_approve: false, can_reject: false }]
      });
      const items = home.actions.status === 'ok' ? home.actions.value.items : [];
      expect(items.map(({ kind, event_id, count }) => [kind, event_id, count])).toEqual([
        ['result_review', EVENT_1, 1]
      ]);
    });

    it('shows no action to a player who cannot review any pending group', async () => {
      const { home } = await readWith({
        [EVENT_1]: [{ ...resultProposal }],
        [EVENT_2]: []
      });
      expect(home.actions).toEqual({ status: 'empty' });
    });

    it('flags a partial list and omits the action when the proposal read fails', async () => {
      const { client } = fakeClient({
        rpc: {
          list_match_events: listBy({ past: [pastRow(EVENT_1)] }),
          get_match_event_result_proposals: () => ({ data: null, error: { message: 'boom' } })
        }
      });
      const home = await readHome(client, USER, { community_id: A });
      expect(home.actions).toEqual({ status: 'ok', value: { items: [], partial: true } });
    });
  });

  it('counts organizer requests on every organized upcoming event, not only the first five', async () => {
    const mine = Array.from({ length: 8 }, (_, index) =>
      upcomingRow(index + 1, { caller_badge: 'creator', status: 'open' })
    );
    const { client, calls } = fakeClient({
      rpc: {
        list_match_events: listBy({ my: mine }),
        list_match_event_registration_requests: () => ({ data: [{}], error: null })
      }
    });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.actions).toMatchObject({ status: 'ok', value: { partial: false } });
    const items = home.actions.status === 'ok' ? home.actions.value.items : [];
    expect(items.map(({ event_id }) => event_id).sort()).toEqual(
      mine.map(({ event_id }) => event_id).sort()
    );
    expect(
      calls.filter(({ name }) => name === 'list_match_event_registration_requests')
    ).toHaveLength(8);
  });

  it('finds the nearest eligible match behind more than 20 earlier cancelled events', async () => {
    const cancelled = Array.from({ length: 30 }, (_, index) =>
      upcomingRow(index + 1, { status: 'cancelled' })
    );
    const valid = upcomingRow(31, { status: 'open' });
    const { client } = fakeClient({
      rpc: {
        list_match_events: (args) =>
          args.p_entry === 'my' ? paged([...cancelled, valid])(args) : { data: [], error: null }
      }
    });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.matches).toMatchObject({
      status: 'ok',
      value: { next: { event_id: valid.event_id } }
    });
  });

  it('pages through full event pages and stops at a bound, never faking an empty answer', async () => {
    const many = Array.from({ length: 260 }, (_, index) =>
      upcomingRow(index + 1, { status: 'cancelled' })
    );
    const { client, calls } = fakeClient({
      rpc: {
        list_match_events: (args) =>
          args.p_entry === 'my' ? paged(many)(args) : { data: [], error: null }
      }
    });
    const home = await readHome(client, USER, { community_id: A });
    const pages = calls.filter(({ args }) => args.p_entry === 'my');
    expect(pages.length).toBeLessThanOrEqual(4);
    expect(
      pages.slice(1).every(({ args }) => typeof args.p_cursor === 'string' && args.p_cursor)
    ).toBe(true);
    expect(home.matches).toEqual({ status: 'error' });
    expect(home.actions).toEqual({ status: 'ok', value: { items: [], partial: true } });
  });

  it('keeps every membership beyond the first page and resolves a deep link to the last one', async () => {
    const rows = Array.from({ length: 120 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 1000).padStart(12, '0')}`,
      name: `Club ${String(index).padStart(3, '0')}`
    }));
    const last = rows.at(-1)!;
    const { client } = fakeClient({
      membershipRows: rows.map(({ id }) => ({ community_id: id })),
      communityRows: rows
    });
    const home = await readHome(client, USER, { community_id: last.id });
    expect(home.communities.status === 'ok' ? home.communities.value : []).toHaveLength(120);
    expect(home.selection).toEqual({ selectedId: last.id, requestedUnavailable: false });
  });

  it('fails the communities section instead of silently truncating an unbounded membership list', async () => {
    const rows = Array.from({ length: 600 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 1000).padStart(12, '0')}`,
      name: `Club ${index}`
    }));
    const { client } = fakeClient({
      membershipRows: rows.map(({ id }) => ({ community_id: id })),
      communityRows: rows
    });
    const home = await readHome(client, USER, { community_id: null });
    expect(home.communities).toEqual({ status: 'error' });
  });

  it('keeps the names when the switcher rows cannot be read, and rejects a lost session', async () => {
    const row = {
      community_id: A,
      name: 'Alpha',
      relation: 'invited',
      role: null,
      member_count: null,
      pending_count: null,
      inviter_name: null,
      since: '2030-01-01T00:00:00Z',
      expires_at: '2030-01-08T00:00:00Z'
    };
    const read = (reply: Reply) =>
      readHome(fakeClient({ rpc: { list_my_communities: () => reply } }).client, USER, {
        community_id: null
      });
    expect((await read({ data: [row], error: null })).my_communities).toEqual([
      {
        id: A,
        name: 'Alpha',
        relation: 'invited',
        inviter_name: null,
        since: row.since,
        expires_at: row.expires_at
      }
    ]);
    for (const reply of [
      { data: null, error: { message: 'boom' } },
      { data: [{ ...row, relation: 'stranger' }], error: null }
    ]) {
      const home = await read(reply);
      expect(home.my_communities).toBeNull();
      expect(home.communities.status).toBe('ok');
    }
    await expect(read({ data: null, error: { code: 'PGRST301' } })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
  });

  it('keeps the unread count unknown instead of zero when its read fails', async () => {
    const { client } = fakeClient({
      rpc: { count_my_unread_notifications: () => ({ data: null, error: { message: 'boom' } }) }
    });
    expect((await readHome(client, USER, { community_id: A })).unread).toBeNull();
  });

  it('fails the communities section without inventing a selection', async () => {
    const { client } = fakeClient({ memberships: { data: null, error: { message: 'boom' } } });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.communities).toEqual({ status: 'error' });
    expect(home.selection.selectedId).toBeNull();
    expect(home.matches).toEqual({ status: 'error' });
  });

  describe('next match detail', () => {
    const next = upcomingRow(1, {
      status: 'open',
      caller_badge: 'creator',
      court_notes: 'Court 3',
      maximum_registrations: 7,
      accepted_count: 4
    });
    const player = (order: number) => ({
      display_name: `Player ${order}`,
      display_level: 3,
      is_provisional: false,
      participation: 'playing',
      group_number: 1,
      reserve_position: null,
      registration_source: 'member',
      accepted_order: order
    });
    const mine = {
      event_id: next.event_id,
      lifecycle: 'accepted',
      registration_source: 'creator',
      participation: 'playing',
      accepted_order: 1,
      position: 1,
      accepted_at: '2030-01-01T00:00:00Z'
    };
    const detailRpc: Rpc = {
      list_match_events: listBy({ my: [next] }),
      list_match_event_registrations: () => ({ data: [1, 2, 3, 4].map(player), error: null }),
      get_my_match_registration: () => ({ data: mine, error: null })
    };
    const lineUpWith = async (rpc: Rpc) => {
      const home = await readHome(fakeClient({ rpc: { ...detailRpc, ...rpc } }).client, USER, {
        community_id: A
      });
      return home.matches.status === 'ok' ? home.matches.value.next : null;
    };

    it('adds the match facts, the own group and the community timezone', async () => {
      const { client, calls } = fakeClient({ rpc: detailRpc });
      const home = await readHome(client, USER, { community_id: A });
      expect(home.matches).toMatchObject({
        status: 'ok',
        value: {
          next: {
            court_notes: 'Court 3',
            maps_url: next.maps_url,
            duration_minutes: next.duration_minutes,
            maximum_registrations: 7,
            accepted_count: 4,
            line_up: { status: 'playing', group: 1 }
          }
        }
      });
      expect(home.timezone).toBe('Europe/Lisbon');
      expect(home.places).toEqual({ status: 'unavailable' });
      expect(home.member_count).toBeNull();
      const names = calls.map(({ name }) => name);
      for (const once of [
        'list_match_event_registrations',
        'get_my_match_registration',
        'get_match_creation_options'
      ])
        expect(names.filter((name) => name === once)).toHaveLength(1);
      expect(names).not.toContain('public_community_discovery');
      expect(JSON.stringify(home)).not.toContain(USER);
    });

    const observedHome = (rpc: Rpc) => observed(() => lineUpWith(rpc));

    it.each(['list_match_event_registrations', 'get_my_match_registration'] as const)(
      'logs the recorded code when %s is refused',
      async (name) => {
        const { value, lines } = await observedHome({
          [name]: () => {
            // What the client's fetch wrapper records for a refused call.
            recordFailure(name, { failure: '42501', source: name, severe: false });
            return { data: null, error: { code: '42501' } };
          }
        });
        expect(value?.line_up).toEqual({ status: 'unavailable' });
        expect(lines).toMatchObject([{ code: 'PARTIAL', failure: '42501', source: name }]);
      }
    );

    it('logs two reads that disagree as unreadable', async () => {
      const { value, lines } = await observedHome({
        get_my_match_registration: () => ({ data: { ...mine, accepted_order: 9 }, error: null })
      });
      expect(value?.line_up).toEqual({ status: 'unavailable' });
      expect(lines).toMatchObject([{ code: 'PARTIAL', failure: 'UNREADABLE_RESPONSE' }]);
    });

    it.each(['list_match_event_registrations', 'get_my_match_registration'] as const)(
      'keeps the card when %s fails',
      async (name) => {
        const card = await lineUpWith({
          [name]: () => ({ data: null, error: { message: 'boom' } })
        });
        expect(card).toMatchObject({
          event_id: next.event_id,
          line_up: { status: 'unavailable' }
        });
      }
    );

    it('marks a malformed roster unavailable', async () => {
      const card = await lineUpWith({
        list_match_event_registrations: () => ({ data: [{}], error: null })
      });
      expect(card?.line_up).toEqual({ status: 'unavailable' });
    });

    it('rejects the view when the session expires on the line-up read', async () => {
      await expect(
        lineUpWith({
          get_my_match_registration: () => ({ data: null, error: { code: 'PGRST301' } })
        })
      ).rejects.toThrow('UNAUTHENTICATED');
    });

    it.each([
      { data: null, error: { message: 'boom' } },
      { data: { communities: 'broken' }, error: null }
    ])('leaves the timezone unknown on a failed read', async (reply) => {
      const home = await readHome(
        fakeClient({ rpc: { get_match_creation_options: () => reply } }).client,
        USER,
        { community_id: A }
      );
      expect(home.timezone).toBeNull();
    });
  });

  describe('places at your level', () => {
    const open = (index: number, overrides: Parameters<typeof upcomingRow>[1] = {}) =>
      upcomingRow(index, {
        status: 'open',
        registration_open: true,
        caller_eligibility: 'member',
        caller_requires_approval: false,
        caller_badge: null,
        ...overrides
      });
    const ineligible = (index: number) => open(index, { caller_eligibility: 'out_of_range' });
    const readWith = async (rows: ReturnType<typeof open>[], rpc: Rpc = {}) => {
      const { client, calls } = fakeClient({
        rpc: {
          list_match_events: (args) =>
            args.p_entry === 'available' ? paged(rows)(args) : { data: [], error: null },
          ...rpc
        }
      });
      const home = await readHome(client, USER, { community_id: A });
      const pages = calls.filter(({ args }) => args.p_entry === 'available').length;
      const counted = calls.some(({ name }) => name === 'public_community_discovery');
      return { home, pages, counted };
    };

    it('returns the first two joinable matches and keeps the open list unfiltered', async () => {
      const rows = [ineligible(1), open(2), open(3), open(4)];
      const { home, pages, counted } = await readWith(rows);
      expect(home.places).toMatchObject({
        status: 'ok',
        value: [{ event_id: rows[1]!.event_id }, { event_id: rows[2]!.event_id }]
      });
      expect(
        home.matches.status === 'ok' && home.matches.value.available?.map((card) => card.event_id)
      ).toEqual(rows.slice(0, 3).map((row) => row.event_id));
      expect(pages).toBe(1);
      expect(counted).toBe(false);
      expect(home.member_count).toBeNull();
    });

    it('counts every open match with a free place, not only the listed two', async () => {
      const full = open(1, {
        accepted_count: 4,
        playing_count: 4,
        reserve_count: 0,
        maximum_registrations: 4
      });
      const rows = [full, ...Array.from({ length: 24 }, (_, i) => open(i + 2))];
      const { home, pages } = await readWith(rows);
      expect(home.places.status === 'ok' && home.places.value).toHaveLength(2);
      expect(home.open_matches).toEqual({ count: 24, exact: true });
      expect(pages).toBe(2);
    });

    it('lists matches with a free place before reserve-only ones', async () => {
      // Six registrations cannot complete a second group, so only reserve seats remain.
      const reserveOnly = (index: number) =>
        open(index, { playing_count: 4, reserve_count: 0, maximum_registrations: 6 });
      const rows = [reserveOnly(1), reserveOnly(2), reserveOnly(3), open(4)];
      const { home } = await readWith(rows);
      expect(home.places).toMatchObject({
        status: 'ok',
        value: [{ event_id: rows[3]!.event_id }, { event_id: rows[0]!.event_id, seats: null }]
      });
    });

    it('promotes a match whose next group is still open', async () => {
      const nextGroup = open(1, { accepted_count: 4, playing_count: 4, reserve_count: 0 });
      const { home } = await readWith([nextGroup]);
      expect(home.places).toMatchObject({
        status: 'ok',
        value: [{ seats: { kind: 'more_to_play', count: 4 } }]
      });
      expect(home.open_matches).toEqual({ count: 1, exact: true });
    });

    it('marks the count inexact when the bounded search stops early', async () => {
      const { home, pages } = await readWith(Array.from({ length: 61 }, (_, i) => open(i + 1)));
      expect(pages).toBe(3);
      expect(home.open_matches).toEqual({ count: 60, exact: false });
    });

    it('keeps a full list when only the counting pages fail', async () => {
      const rows = Array.from({ length: 20 }, (_, i) => open(i + 1));
      const { client } = fakeClient({
        rpc: {
          list_match_events: (args) => {
            if (args.p_entry !== 'available') return { data: [], error: null };
            return args.p_cursor ? { data: null, error: { message: 'boom' } } : paged(rows)(args);
          }
        }
      });
      const home = await readHome(client, USER, { community_id: A });
      expect(home.places.status).toBe('ok');
      expect(home.open_matches).toEqual({ count: 20, exact: false });
    });

    it('reports an error when a later page fails before two places are free', async () => {
      const rows = Array.from({ length: 20 }, (_, i) =>
        open(i + 1, { playing_count: 4, reserve_count: 0, maximum_registrations: 6 })
      );
      const { client } = fakeClient({
        rpc: {
          list_match_events: (args) => {
            if (args.p_entry !== 'available') return { data: [], error: null };
            return args.p_cursor ? { data: null, error: { message: 'boom' } } : paged(rows)(args);
          }
        }
      });
      const home = await readHome(client, USER, { community_id: A });
      expect(home.places.status).toBe('error');
    });

    it('keeps the next match when the open matches cannot be read', async () => {
      const next = upcomingRow(1, { status: 'open', caller_badge: 'playing' });
      for (const mine of [[next], []]) {
        const { client } = fakeClient({
          rpc: {
            list_match_events: (args) =>
              args.p_entry === 'available'
                ? { data: null, error: { message: 'boom' } }
                : { data: args.p_entry === 'my' ? mine : [], error: null }
          }
        });
        const home = await readHome(client, USER, { community_id: A });
        expect(home.matches).toMatchObject(
          mine.length
            ? { status: 'ok', value: { next: { event_id: next.event_id }, available: null } }
            : { status: 'error' }
        );
        expect(home.places.status).toBe(mine.length ? 'unavailable' : 'error');
      }
    });

    it('looks past a full page of ineligible matches', async () => {
      const rows = [...Array.from({ length: 25 }, (_, i) => ineligible(i + 1)), open(26)];
      const { home, pages } = await readWith(rows);
      expect(home.places).toMatchObject({
        status: 'ok',
        value: [{ event_id: rows[25]!.event_id }]
      });
      expect(pages).toBe(2);
    });

    it('stops after three pages, then counts the members', async () => {
      const rows = [...Array.from({ length: 60 }, (_, i) => ineligible(i + 1)), open(61)];
      const { home, pages, counted } = await readWith(rows);
      expect(pages).toBe(3);
      expect(home.places).toEqual({ status: 'empty' });
      expect(counted).toBe(true);
      expect(home.member_count).toBe(12);
    });

    it.each([
      { data: null, error: null },
      { data: null, error: { message: 'boom' } }
    ])('keeps the member count unknown for a private community or a failure', async (reply) => {
      const { home } = await readWith([], { public_community_discovery: () => reply });
      expect(home.places).toEqual({ status: 'empty' });
      expect(home.member_count).toBeNull();
    });

    it('fails alone when a later page fails', async () => {
      const rows = Array.from({ length: 20 }, (_, i) => ineligible(i + 1));
      const { client } = fakeClient({
        rpc: {
          list_match_events: (args) => {
            if (args.p_entry !== 'available') return { data: [], error: null };
            return args.p_cursor ? { data: null, error: { message: 'boom' } } : paged(rows)(args);
          }
        }
      });
      const home = await readHome(client, USER, { community_id: A });
      expect(home.places).toEqual({ status: 'error' });
      expect(home.matches.status).toBe('ok');
      expect(home.member_count).toBeNull();
    });

    it('is not reported as empty when the caller matches could not be read', async () => {
      const { client } = fakeClient({
        rpc: {
          list_match_events: (args) =>
            args.p_entry === 'my'
              ? { data: null, error: { message: 'boom' } }
              : { data: [], error: null }
        }
      });
      const home = await readHome(client, USER, { community_id: A });
      expect(home.places).toEqual({ status: 'error' });
    });
  });

  it('gives a single pending result its score, submitter and deadline', async () => {
    const past = makeMatchRpcListRow({
      event_id: EVENT_1,
      caller_badge: 'playing',
      is_past: true,
      status: 'open',
      result_summary: {
        ...makeMatchRpcListRow().result_summary,
        expected_group_count: 1,
        pending_group_count: 1,
        results_roster_frozen: true
      }
    });
    const { client } = fakeClient({
      rpc: {
        list_match_events: listBy({ past: [past] }),
        get_match_event_result_proposals: () => ({
          data: [{ ...resultProposal, can_approve: true, can_reject: true }],
          error: null
        })
      }
    });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.actions).toMatchObject({
      status: 'ok',
      value: {
        items: [
          {
            review: { sets: resultProposal.sets, submitter_name: 'Player' },
            deadline_at: resultProposal.review_deadline_at
          }
        ]
      }
    });
    expect(JSON.stringify(home)).not.toContain(resultProposal.submitted_by);
  });

  it('sends no League player id to the browser', async () => {
    const entry = { user_id: B, display_name: 'Ana', position: 1, wins: 1, losses: 0 };
    const { client } = fakeClient({
      rpc: {
        list_leagues: () => ({
          data: {
            leagues: [{ id: EVENT_1, name: 'League', status: 'active', start_at: '2030-01-01' }],
            truncated: false
          },
          error: null
        }),
        get_league_standings: () => ({ data: { entries: [entry] }, error: null })
      }
    });
    const home = await readHome(client, USER, { community_id: A });
    expect(home.ranking).toMatchObject({
      status: 'ok',
      value: { league: { status: 'ok', value: { top: [{ display_name: 'Ana' }] } } }
    });
    expect(JSON.stringify(home.ranking)).not.toContain(B);
  });

  it.each([
    ['in the middle', USER, { ahead: 'Bo', behind: 'Dee', tied: 'Cy' }],
    ['first', 'u1', { ahead: null, behind: 'Bo', tied: null }],
    ['last', 'u5', { ahead: 'Cy', behind: null, tied: null }],
    ['outside the table', 'u9', { ahead: null, behind: null, tied: null }]
  ])(
    'returns the season and the neighbours of a caller %s of the table',
    async (_place, viewer, names) => {
      const entries = [
        ['u1', 'Ana', 1],
        ['u2', 'Bo', 2],
        [USER, 'Me', 3],
        ['u4', 'Cy', 3],
        ['u5', 'Dee', 5]
      ].map(([user_id, display_name, position]) => ({
        user_id: viewer !== USER && user_id === USER ? 'u3' : user_id,
        display_name,
        position,
        matches: 4,
        wins: 2,
        losses: 1,
        draws: 1,
        sets_won: 5,
        sets_lost: 3,
        set_differential: 2
      }));
      const { client } = fakeClient({
        rpc: {
          list_leagues: () => ({
            data: {
              leagues: [
                {
                  id: EVENT_1,
                  name: 'League',
                  status: 'active',
                  start_at: '2030-01-01',
                  timezone: 'Europe/Madrid',
                  start_date: '2030-01-01',
                  end_date: '2030-03-01',
                  end_mode: 'fixed_date'
                }
              ],
              truncated: false
            },
            error: null
          }),
          get_league_standings: () => ({ data: { entries }, error: null })
        }
      });

      const home = await readHome(client, viewer, { community_id: A });

      const league =
        home.ranking.status === 'ok' && home.ranking.value.league.status === 'ok'
          ? home.ranking.value.league.value
          : null;
      const detail = league?.detail;
      expect(detail).toMatchObject({
        timezone: 'Europe/Madrid',
        start_date: '2030-01-01',
        end_date: '2030-03-01',
        end_mode: 'fixed_date',
        participants: 5
      });
      expect({
        ahead: detail?.ahead?.display_name ?? null,
        behind: detail?.behind?.display_name ?? null,
        tied: detail?.tied?.display_name ?? null
      }).toEqual(names);
      const own: unknown = expect.objectContaining({
        isSelf: true,
        matches: 4,
        draws: 1,
        sets_won: 5,
        sets_lost: 3,
        set_differential: 2
      });
      expect(detail?.self ?? null).toEqual(viewer === 'u9' ? null : own);
      expect(JSON.stringify(home.ranking)).not.toMatch(/user_id|u[1-5]"/);
    }
  );

  it('rejects the whole view when the session is invalid', async () => {
    const { client } = fakeClient({ memberships: { data: null, error: { code: 'PGRST301' } } });
    await expect(readHome(client, USER, { community_id: null })).rejects.toThrow('UNAUTHENTICATED');

    const section = fakeClient({
      rpc: { list_match_events: () => ({ data: null, error: { message: 'JWT expired' } }) }
    });
    await expect(readHome(section.client, USER, { community_id: A })).rejects.toThrow(
      'UNAUTHENTICATED'
    );

    mocks.readRatingHistory.mockResolvedValue({ status: 'error', code: 'unauthenticated' });
    await expect(readHome(fakeClient({}).client, USER, { community_id: A })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
  });
});
