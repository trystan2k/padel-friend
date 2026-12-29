import { beforeEach, describe, expect, it, vi } from 'vitest';
import { notificationRowText } from '../src/features/notifications/notification-row-text';
import type { MatchNotificationContext } from '../src/features/notifications/notification-target';
import { loadNotificationInbox } from '../src/routes/_protected.notifications.index';

type Read = (options?: unknown) => Promise<unknown>;
const mocks = vi.hoisted(() => ({
  list: vi.fn<Read>(),
  attention: vi.fn<Read>(),
  timezone: vi.fn<Read>(),
  home: vi.fn<Read>()
}));

vi.mock('../src/features/notifications/notifications.functions', () => ({
  listMyNotifications: mocks.list,
  listMyNotificationAttention: mocks.attention
}));
vi.mock('../src/features/notifications/notification-inbox.functions', () => ({
  getMyInboxTimezone: mocks.timezone
}));
vi.mock('../src/features/home/home.functions', () => ({ getHome: mocks.home }));

const empty = { items: [], nextCursor: null, unreadCount: 0, asOf: '2026-10-15T12:00:00.000Z' };
const next = { event_id: 'event', venue_name: 'Court' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue(empty);
  mocks.attention.mockResolvedValue({ items: [], total: 0 });
  mocks.timezone.mockResolvedValue('Europe/Madrid');
  mocks.home.mockResolvedValue({ matches: { status: 'ok', value: { next } } });
});

describe('notification inbox loader', () => {
  it('reads the next match only when there is nothing at all', async () => {
    await expect(loadNotificationInbox()).resolves.toMatchObject({
      timezone: 'Europe/Madrid',
      nextMatch: next
    });

    mocks.list.mockResolvedValue({ ...empty, items: [{ id: '1' }] });
    mocks.home.mockClear();
    await expect(loadNotificationInbox()).resolves.toMatchObject({ nextMatch: null });
    expect(mocks.home).not.toHaveBeenCalled();
  });

  it('keeps the page when a secondary read fails, but not on an expired session', async () => {
    mocks.attention.mockRejectedValue(new Error('missing function'));
    mocks.timezone.mockRejectedValue(new Error('down'));
    await expect(loadNotificationInbox()).resolves.toMatchObject({
      attention: null,
      timezone: null,
      nextMatch: null
    });

    mocks.attention.mockRejectedValue(new Error('UNAUTHENTICATED'));
    await expect(loadNotificationInbox()).rejects.toThrow('UNAUTHENTICATED');
  });
});

describe('notification row text', () => {
  const context: MatchNotificationContext = {
    match_event_id: 'event',
    creator_display_name: 'Organizer',
    scheduled_at: '2026-10-19T09:00:00.000Z',
    timezone: 'UTC',
    venue: 'Arena',
    event_type: 'friendly',
    playing_count: 4,
    reserve_count: 1,
    price_minor: null,
    currency: null,
    caller_roster_position: 6
  };
  const meta = (kind: string, extra: Partial<MatchNotificationContext>) => row(kind, extra).meta;
  const row = (kind: string, extra: Partial<MatchNotificationContext>) =>
    notificationRowText(
      {
        id: '1',
        kind,
        category: 'matches',
        created_at: '2026-10-15T12:00:00.000Z',
        read_at: null,
        matchContext: { ...context, ...extra }
      },
      {
        t: (key, options) =>
          typeof options?.position === 'number' ? `${key}:${options.position}` : key,
        locale: 'en',
        timeZone: 'UTC'
      }
    );

  it('names a reserve place only while the caller still holds it', () => {
    expect(meta('match_registration_reserve', { caller_participation: 'reserve' })).toContain(
      'notifications.row.reserveNumber:2 · Arena'
    );
    expect(meta('match_registration_reserve', { caller_participation: 'playing' })).not.toContain(
      'reserveNumber'
    );
  });

  it('tells a promoted player that they joined the match, with their group', () => {
    const text = row('match_registration_reserve', { caller_participation: 'playing' });
    expect(text.title).toBe('notifications.kinds.match_registration_joined');
    expect(text.meta).toContain('notifications.row.playingGroup · Arena');
  });

  it.each(['match_registration_reserve', 'match_registration_approved'])(
    'reads %s as a filling group while another group fits, without a queue number',
    (kind) => {
      for (const maximum_registrations of [null, 8]) {
        const text = row(kind, { caller_participation: 'reserve', maximum_registrations });
        expect(text.meta).toContain('notifications.row.groupFilling · Arena');
        expect(text.title).toBe(
          kind === 'match_registration_reserve'
            ? 'notifications.kinds.match_registration_filling'
            : 'notifications.kinds.match_registration_approved'
        );
      }
    }
  );

  it.each([
    ['no further group fits', { maximum_registrations: 7 }],
    ['the context has no maximum field', {}],
    ['the match is cancelled', { maximum_registrations: 8, event_status: 'cancelled' }]
  ])('keeps the reserve wording when %s', (_case, extra) => {
    const text = row('match_registration_reserve', { caller_participation: 'reserve', ...extra });
    expect(text.title).toBe('notifications.kinds.match_registration_reserve');
    expect(text.meta).toContain('notifications.row.reserveNumber:2');
  });

  it('says how an answered request ended', () => {
    expect(meta('match_registration_requested', { registration_status: 'rejected' })).toContain(
      'notifications.row.status.rejected · Arena'
    );
  });
});
