/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';

const mocks = vi.hoisted(() => ({
  join: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>(),
  getCommunity: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getTimeline: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));

vi.mock('../src/features/community/community.functions', () => ({
  joinCommunity: mocks.join,
  getPublicCommunity: mocks.getCommunity,
  getMyMembershipTimeline: mocks.getTimeline
}));
vi.mock('../src/features/matches/match-registration.functions', () => ({
  submitMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  decideMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getMyMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  listMatchEventRegistrationRequests: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: mocks.invalidate }),
  Link: ({ children }: { children: import('react').ReactNode }) => <a href="/">{children}</a>
}));

import { MatchDetailPage } from '../src/features/matches/MatchDetailPage';
import type { MatchCommunity } from '../src/features/matches/MatchCommunityJoin';
import type { MatchEventDetail } from '../src/features/matches/match-contracts';
import { loadMatchCommunity } from '../src/routes/_protected.matches.$eventId';
import { makeMatchDetail } from './helpers/match-fixtures';
import { makeMatchManagement } from './helpers/match-management-capabilities';

const COMMUNITY_ID = '11111111-1111-4111-8111-111111111111';
const copy = en.matches.detail.community;
const named = (text: string) => text.replace('{{name}}', 'Northside');

const community = (joinPolicy: 'instant' | 'admin_approval' = 'instant') => ({
  id: COMMUNITY_ID,
  name: 'Northside',
  description: null,
  logo_path: null,
  city_label: null,
  visibility: 'public' as const,
  join_policy: joinPolicy,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  member_count: 4
});
const read: MatchCommunity = { status: 'ok', community: community(), membership: null };

const match = (extra: Partial<MatchEventDetail> = {}) => {
  const startsAt = Date.now() + 9 * 60 * 60 * 1000;
  return makeMatchDetail({
    as_of: new Date().toISOString(),
    starts_at: new Date(startsAt).toISOString(),
    registration_cutoff_at: new Date(startsAt - 60 * 60 * 1000).toISOString(),
    visibility: 'community_open',
    caller_eligibility: 'ranked_members_only',
    registration_open: true,
    ...extra
  });
};

const page = (event: MatchEventDetail, value: MatchCommunity | null) => (
  <I18nextProvider i18n={createI18n('en')}>
    <MatchDetailPage
      event={event}
      registration={{ state: 'none' }}
      management={makeMatchManagement()}
      roster={[]}
      community={value}
    />
  </I18nextProvider>
);

const joinButton = () => screen.getByRole<HTMLButtonElement>('button', { name: named(copy.join) });
const press = () => userEvent.click(joinButton());

beforeEach(() => {
  mocks.join.mockReset();
  mocks.invalidate.mockReset().mockResolvedValue(undefined);
  mocks.getCommunity.mockReset().mockResolvedValue(community());
  mocks.getTimeline.mockReset().mockResolvedValue({ intervals: [] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('joining the community of a members-only match', () => {
  it('announces the membership, reloads and hands focus to the match button', async () => {
    mocks.join.mockResolvedValue({ community_id: COMMUNITY_ID, status: 'active' });
    const view = render(page(match(), read));
    await press();
    expect(mocks.join).toHaveBeenCalledWith({ data: { community_id: COMMUNITY_ID } });
    expect(await screen.findByText(named(copy.joined))).toBeTruthy();
    expect(mocks.invalidate).toHaveBeenCalledOnce();
    view.rerender(page(match({ caller_eligibility: 'member' }), null));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: en.matchRegistration.join.button })
    );
  });

  it.each([
    [
      'a request that waits for approval',
      () => mocks.join.mockResolvedValue({ status: 'pending' }),
      copy.checking
    ],
    [
      'an inactive membership',
      () => mocks.join.mockRejectedValue(new Error('MEMBERSHIP_INACTIVE')),
      copy.inactive
    ],
    [
      'a closed community',
      () => mocks.join.mockRejectedValue(new Error('COMMUNITY_NOT_ELIGIBLE')),
      copy.notOpen
    ]
  ])('ends %s with no way to press join again', async (_case, arrange, text) => {
    arrange();
    render(page(match(), read));
    await press();
    expect(await screen.findByText(named(text))).toBeTruthy();
    expect(screen.queryByRole('button', { name: named(copy.join) })).toBeNull();
    expect(screen.getByRole('link', { name: en.matches.detail.action.findAnother })).toBeTruthy();
  });

  it('asks to join when the community approves its members', () => {
    render(page(match(), { ...read, community: community('admin_approval') }));
    expect(screen.getByRole('button', { name: named(copy.ask) })).toBeTruthy();
  });

  it('reloads when the server already has the request', async () => {
    mocks.join.mockRejectedValue(new Error('ALREADY_MEMBER_OR_PENDING'));
    render(page(match(), read));
    await press();
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledOnce());
    expect(screen.queryByText(copy.failed)).toBeNull();
  });

  it('keeps the button after a failure', async () => {
    mocks.join.mockRejectedValue(new Error('COMMUNITY_JOIN_FAILED'));
    render(page(match(), read));
    await press();
    expect(await screen.findByText(copy.failed)).toBeTruthy();
    expect(joinButton().disabled).toBe(false);
  });

  it('sends one request for a double press', async () => {
    mocks.join.mockReturnValue(new Promise(() => undefined));
    render(page(match(), read));
    await userEvent.dblClick(joinButton());
    expect(mocks.join).toHaveBeenCalledOnce();
  });

  it('sends nothing offline, and queues nothing', () => {
    render(page(match(), read));
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(joinButton().disabled).toBe(true);
    expect(screen.getByText(en.matchRegistration.feedback.offline)).toBeTruthy();
    expect(mocks.join).not.toHaveBeenCalled();
  });
});

describe('reading the community', () => {
  it.each([
    ['a member', { caller_eligibility: 'member' as const }],
    ['a closed match', { registration_open: false }]
  ])('reads nothing for %s', async (_case, extra) => {
    await expect(loadMatchCommunity(match(extra))).resolves.toBeNull();
    expect(mocks.getCommunity).not.toHaveBeenCalled();
  });

  it.each([
    [[], null],
    [[{ status: 'active' }, { status: 'pending' }], 'pending'],
    [[{ status: 'inactive' }], 'inactive']
  ])('keeps the membership %j over a reload', async (intervals, membership) => {
    mocks.getTimeline.mockResolvedValue({ intervals });
    await expect(loadMatchCommunity(match())).resolves.toMatchObject({ status: 'ok', membership });
  });

  it('says when the community cannot be read', async () => {
    mocks.getCommunity.mockRejectedValue(new Error('boom'));
    await expect(loadMatchCommunity(match())).resolves.toEqual({ status: 'error' });
  });
});
