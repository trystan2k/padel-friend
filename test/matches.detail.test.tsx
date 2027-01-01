/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { Locale } from '../src/i18n/config';
import type { MyMatchRegistration } from '../src/features/matches/match-registration-model';
import en from '../src/locales/en/translation.json';

const routeMocks = vi.hoisted(() => ({
  getMatchEvent: vi.fn<(options: { data: { event_id: string } }) => Promise<unknown>>()
}));
vi.mock('../src/features/matches/matches.functions', () => ({
  getMatchEvent: routeMocks.getMatchEvent
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: vi.fn<() => Promise<void>>() }),
  Link: ({
    children,
    to,
    hash,
    ...props
  }: import('react').ComponentProps<'a'> & { to: string; hash?: string }) => (
    <a href={hash ? `#${hash}` : to} {...props}>
      {children}
    </a>
  )
}));
import { shareLink } from '../src/lib/share-link';
import { MatchDetailPage } from '../src/features/matches/MatchDetailPage';
import { loadMatchDetail } from '../src/routes/_protected.matches.$eventId';
import type { MatchEventDetail } from '../src/features/matches/match-contracts';
import { makeMatchDetail } from './helpers/match-fixtures';
import { makeMatchManagement } from './helpers/match-management-capabilities';

const event = (id = 1, extra: Partial<MatchEventDetail> = {}): MatchEventDetail =>
  makeMatchDetail({
    event_id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    community_id: '11111111-1111-4111-8111-111111111111',
    community_name: 'Club Hidden',
    creator_id: '22222222-2222-4222-8222-222222222222',
    creator_name: 'Ana Silva',
    creator_level: 3.5,
    starts_at: '2026-10-20T18:30:00.000Z',
    timezone: 'Europe/Madrid',
    event_type: 'friendly',
    visibility: 'invite_only',
    team_assignment_mode: 'POST_MATCH_TEAMS',
    venue_name: 'Court Central',
    maps_url: 'https://www.google.com/maps/place/Court+Central',
    photo_url: 'https://example.test/photo.jpg',
    notes: 'Bring water',
    court_notes: null,
    duration_minutes: 90,
    payment_note: null,
    court_booked: true,
    restriction_enabled: false,
    min_level: null,
    max_level: null,
    registration_cutoff_at: '2026-10-20T17:30:00.000Z',
    price_minor: 1250,
    currency: 'EUR',
    accepted_count: 5,
    playing_count: 4,
    reserve_count: 1,
    reserve_not_playing_count: 0,
    group_count: 1,
    more_needed: 3,
    caller_badge: 'invited',
    is_past: false,
    registration_open: true,
    caller_eligibility: 'nonmember',
    caller_is_invited: true,
    caller_requires_approval: false,
    ...extra
  });
function mount(
  value: MatchEventDetail | null,
  locale: Locale = 'en',
  props: { loadError?: boolean; onRetry?: () => void } = {}
) {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <MatchDetailPage roster={[]} event={value} {...props} />
    </I18nextProvider>
  );
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Object.defineProperty(window.navigator, 'share', { configurable: true, value: undefined });
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: undefined });
});

describe('match detail surface', () => {
  it.each(['en', 'pt-BR', 'es'] as const)(
    'renders organizer card and menu without a leave action for organizer-only (%s)',
    async (locale) => {
      const i18n = createI18n(locale);
      const base = makeMatchManagement();
      render(
        <I18nextProvider i18n={i18n}>
          <MatchDetailPage
            roster={[]}
            event={event()}
            management={makeMatchManagement({
              is_organizer: true,
              actions: {
                ...base.actions,
                transfer: { allowed: true, reason: null },
                cancel: { allowed: true, reason: null },
                edit: { allowed: true, reason: null }
              }
            })}
          />
        </I18nextProvider>
      );
      expect(screen.getByRole('region', { name: i18n.t('matches.management.title') })).toBeTruthy();
      expect(screen.getByText(i18n.t('matches.management.organizerOnly'))).toBeTruthy();
      expect(
        screen.getByRole('button', { name: i18n.t('matches.management.edit.title') })
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: i18n.t('matches.management.leave') })).toBeNull();
      screen.getByRole('button', { name: i18n.t('matches.management.actions') }).focus();
      await userEvent.keyboard('{ArrowDown}');
      expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([
        i18n.t('matches.management.transfer'),
        i18n.t('matches.addPlayer.action'),
        i18n.t('matches.management.cancelMatch')
      ]);
      await userEvent.click(
        screen.getByRole('menuitem', { name: i18n.t('matches.management.transfer') })
      );
      expect(
        await screen.findByRole('dialog', { name: i18n.t('matches.management.transferTitle') })
      ).toBeTruthy();
    }
  );
  it.each(['started', 'result_protected', 'cancelled'] as const)(
    'omits management card, actions, and edit for %s',
    (reason) => {
      const base = makeMatchManagement();
      render(
        <I18nextProvider i18n={createI18n('en')}>
          <MatchDetailPage
            roster={[]}
            event={event()}
            management={makeMatchManagement({
              is_organizer: true,
              actions: { ...base.actions, edit: { allowed: false, reason } }
            })}
          />
        </I18nextProvider>
      );
      expect(screen.queryByRole('region', { name: 'Match management' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Actions' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Edit match details' })).toBeNull();
    }
  );
  it.each(['en', 'pt-BR', 'es'] as const)(
    'gives the page one h1 with the time and venue, and a bar without one, in %s',
    (locale) => {
      const i18n = createI18n(locale);
      const match = event(1, { visibility: 'community_open' });
      mount(match, locale);
      const headings = screen.getAllByRole('heading', { level: 1 });
      expect(headings).toHaveLength(1);
      expect(headings[0]!.id).toBe('match-detail-heading');
      expect(headings[0]!.textContent).toContain('Court Central');
      const back = screen.getByRole('link', { name: i18n.t('matches.back') });
      expect(back.getAttribute('href')).toBe('/matches');
      expect(screen.getByRole('button', { name: i18n.t('matches.detail.share') }).textContent).toBe(
        i18n.t('matches.detail.shareShort')
      );
      const map = screen.getByRole('link', {
        name: i18n.t('matches.detail.viewCourtLocationFor', { venue: match.venue_name })
      });
      expect(map.getAttribute('href')).toBe(match.maps_url);
      expect(map.getAttribute('rel')).toBe('noopener noreferrer');
      expect(screen.queryByRole('textbox')).toBeNull();
    }
  );
  it.each(['started', 'result_protected'] as const)(
    'places the %s management notice above overview for registered managers only',
    (reason) => {
      const match = event();
      const registration: MyMatchRegistration = {
        state: 'accepted',
        event_id: match.event_id,
        attempt_id: match.event_id,
        participation: 'playing',
        accepted_order: 1,
        position: 1,
        registration_source: 'member',
        requested_at: '2026-10-18T09:00:00.000Z',
        approved_at: null,
        accepted_at: '2026-10-18T09:00:00.000Z'
      };
      const view = render(
        <I18nextProvider i18n={createI18n('en')}>
          <MatchDetailPage
            roster={[]}
            event={match}
            registration={registration}
            management={makeMatchManagement({
              is_organizer: true,
              actions: {
                ...makeMatchManagement().actions,
                edit: { allowed: false, reason }
              }
            })}
          />
        </I18nextProvider>
      );
      const copy = en.matches.management.unavailable;
      const notice = screen.getByRole('region', { name: en.matches.detail.statusTitles[reason] });
      expect(notice.textContent).toContain(
        reason === 'started' ? copy.started : copy.resultProtected
      );
      expect(
        screen.getAllByText(reason === 'started' ? copy.started : copy.resultProtected, {
          exact: false
        })
      ).toHaveLength(1);
      const overview = screen.getByRole('heading', { level: 1 });
      expect(notice.compareDocumentPosition(overview) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
        0
      );
      view.rerender(
        <I18nextProvider i18n={createI18n('en')}>
          <MatchDetailPage
            roster={[]}
            event={match}
            registration={registration}
            management={null}
          />
        </I18nextProvider>
      );
      expect(screen.queryByText(copy.started)).toBeNull();
      expect(screen.queryByText(copy.resultProtected)).toBeNull();
      for (const unavailable of screen.queryAllByText(en.matches.management.errors.unavailable)) {
        expect(
          overview.compareDocumentPosition(unavailable) & Node.DOCUMENT_POSITION_FOLLOWING
        ).not.toBe(0);
      }
    }
  );
  it('explains cutoff restrictions without erasing accepted participation', () => {
    const match = event(24, { registration_open: false });
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage
          roster={[]}
          event={match}
          registration={{
            state: 'accepted',
            event_id: match.event_id,
            attempt_id: match.event_id,
            participation: 'playing',
            accepted_order: 1,
            position: 1,
            registration_source: 'member',
            requested_at: '2026-10-18T09:00:00.000Z',
            approved_at: null,
            accepted_at: '2026-10-18T09:00:00.000Z'
          }}
          management={makeMatchManagement({
            actions: {
              ...makeMatchManagement().actions,
              edit: { allowed: false, reason: 'closed' }
            }
          })}
        />
      </I18nextProvider>
    );
    // The hero's pill says it once; the card says what that means for the place.
    expect(screen.getByText(en.matches.detail.pill.closed)).toBeTruthy();
    expect(screen.queryByText(en.matches.management.unavailable.cutoff)).toBeNull();
    expect(screen.getByText(en.matchRegistration.place.plansClosed)).toBeTruthy();
    expect(screen.queryByRole('button', { name: en.matches.management.leave })).toBeNull();
  });
  it.each(['pending', 'expired'] as const)(
    'places the %s invitation before overview and preserves terminal explanation at cutoff',
    (status) => {
      const i18n = createI18n('en');
      render(
        <I18nextProvider i18n={i18n}>
          <MatchDetailPage
            roster={[]}
            // An invitation still waiting for its answer means registration is still open.
            event={event(1, status === 'pending' ? { as_of: '2026-10-18T10:00:00.000Z' } : {})}
            management={makeMatchManagement({
              actions: {
                ...makeMatchManagement().actions,
                edit: { allowed: false, reason: 'closed' }
              }
            })}
            invitation={{
              invitation_id: event().event_id,
              status: 'pending',
              effective_status: status,
              expires_at: event().registration_cutoff_at,
              responded_at: null,
              inviter_name: null
            }}
          />
        </I18nextProvider>
      );
      const panel = screen.getByRole('region', {
        name: en.matches.invitations.title
      });
      const overview = screen.getByRole('heading', { level: 1 });
      // Below the hero: it needs an answer, after the match it is about.
      expect(overview.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
        0
      );
      expect(panel.textContent).toContain(
        i18n.t(`matches.invitations.${status === 'expired' ? 'youExpired' : 'invitedUnnamed'}`)
      );
      for (const name of [en.matches.invitations.accept, en.matches.invitations.declineShort]) {
        expect(screen.queryAllByRole('button', { name })).toHaveLength(
          status === 'expired' ? 0 : 1
        );
      }
    }
  );

  it('renders invalidated minor facts without retaining the old venue currency price or notes', () => {
    const view = mount(event());
    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage
          roster={[]}
          event={event(1, {
            venue_name: 'Updated court',
            maps_url: 'https://maps.app.goo.gl/updated',
            price_minor: 2450,
            currency: 'USD',
            notes: 'Updated notes',
            court_notes: 'Court B',
            payment_note: 'Pay online'
          })}
        />
      </I18nextProvider>
    );
    expect(screen.getByRole('heading', { level: 1, name: /Updated court/ })).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'View court location for Updated court' })
        .getAttribute('href')
    ).toBe('https://maps.app.goo.gl/updated');
    expect(screen.getByText(/\$24\.50/)).toBeTruthy();
    expect(screen.queryByText(/€12\.50/)).toBeNull();
    expect(screen.getByText(/Updated notes/)).toBeTruthy();
    expect(screen.queryByText(/Bring water/)).toBeNull();
    expect(screen.getByText(/Court B/)).toBeTruthy();
    expect(screen.getByText(/Pay online/)).toBeTruthy();
  });
  it('renders a cancelled match without court, counts or facts, and a way out', () => {
    mount(event(1, { status: 'cancelled', registration_open: false }));
    expect(screen.getByText(en.matches.management.cancelled)).toBeTruthy();
    expect(
      screen.getByRole('region', { name: en.matches.detail.statusTitles.cancelled }).textContent
    ).toContain(en.matches.management.unavailable.cancelled);
    expect(screen.queryByText(en.matches.detail.facts.perPlayer)).toBeNull();
    expect(screen.queryByRole('list', { name: /Group/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join match' })).toBeNull();
    expect(
      screen.getByRole('link', { name: en.matches.detail.action.findAnother }).getAttribute('href')
    ).toBe('/matches');
  });
  it('shows the facts and the details from the event, and nothing without a source', () => {
    mount(event(12, { court_notes: 'Court 2', payment_note: 'Pay at the club' }));
    expect(screen.getByText('€12.50')).toBeTruthy();
    expect(screen.getByText(en.matches.detail.facts.any)).toBeTruthy();
    const details = screen.getByRole('region', { name: en.matches.detail.details.title });
    expect(details.textContent).toContain('Ana Silva');
    expect(details.textContent).toContain('Court bookedYes');
    expect(details.textContent).toContain('Court 2');
    expect(details.textContent).toContain('Pay at the club');
    expect(details.textContent).toContain('Bring water');
    expect(screen.queryByText(/Club Hidden|saved_venue_id/i)).toBeNull();
    cleanup();
    mount(
      event(13, {
        creator_name: null,
        court_booked: undefined,
        notes: null,
        price_minor: null,
        currency: null,
        photo_url: null
      })
    );
    expect(screen.queryByRole('region', { name: en.matches.detail.details.title })).toBeNull();
    expect(screen.queryByText(en.matches.detail.facts.perPlayer)).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });
  it('formats money by locale', () => {
    mount(event(2, { price_minor: 1250, currency: 'BRL' }), 'pt-BR');
    expect(screen.getByText(/R\$\s?12,50/)).toBeTruthy();
  });
  it('renders unavailable event and server-error retry states', async () => {
    mount(null);
    expect(screen.getByText(en.matches.unavailable)).toBeTruthy();
    cleanup();
    const retry = vi.fn<() => void>();
    mount(null, 'en', { loadError: true, onRetry: retry });
    expect(screen.getByRole('heading', { name: en.matches.error })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: en.loadError.retry }));
    expect(retry).toHaveBeenCalledOnce();
  });
  it('renders a retryable registration error region when the registration read fails', async () => {
    const retry = vi.fn<() => void>();
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage
          roster={[]}
          event={event(20)}
          registration={null}
          registrationError
          onRetry={retry}
        />
      </I18nextProvider>
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(en.matchRegistration.loadError.body);
    expect(
      screen.getByRole('heading', { name: en.matchRegistration.loadError.title })
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: en.matchRegistration.loadError.retry }));
    expect(retry).toHaveBeenCalledOnce();
    // The registration error surface does not depend on registration data.
    expect(screen.queryByRole('button', { name: en.matchRegistration.join.button })).toBeNull();
  });
  it('keeps missing events unavailable and retries transient detail RPC failures', async () => {
    const eventId = event(44).event_id;
    routeMocks.getMatchEvent.mockResolvedValueOnce({ status: 'unavailable' });
    const unavailable = await loadMatchDetail(eventId);
    expect(unavailable).toEqual({ event: null, failed: false });
    mount(unavailable.event);
    expect(screen.getByText(en.matches.unavailable)).toBeTruthy();

    cleanup();
    routeMocks.getMatchEvent
      .mockReset()
      .mockResolvedValueOnce({ status: 'error' })
      .mockResolvedValueOnce({ status: 'ok', event: event(44) });
    let result = await loadMatchDetail(eventId);
    expect(result).toEqual({ event: null, failed: true });
    let view: ReturnType<typeof mount>;
    const onRetry = async () => {
      result = await loadMatchDetail(eventId);
      view.rerender(
        <I18nextProvider i18n={createI18n('en')}>
          <MatchDetailPage roster={[]} event={result.event} loadError={result.failed} />
        </I18nextProvider>
      );
    };
    view = mount(result.event, 'en', { loadError: result.failed, onRetry });
    expect(screen.getByRole('heading', { name: en.matches.error })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: en.loadError.retry }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: /Court Central/ })).toBeTruthy()
    );
    expect(routeMocks.getMatchEvent).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('heading', { name: en.matches.error })).toBeNull();
  });
  it('uses navigator.share when available', async () => {
    const share = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, 'share', { configurable: true, value: share });
    mount(event(5));
    await userEvent.setup().click(screen.getByRole('button', { name: en.matches.detail.share }));
    expect(share).toHaveBeenCalledWith({
      url: `${window.location.origin}/matches/${event(5).event_id}`
    });
  });
  it('falls back to clipboard and resets copied state when event id changes', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    const canonical = `${window.location.origin}/matches/${event(6).event_id}`;
    // Model a browser without navigator.share: production reads the platform
    // from window.navigator when no sharePlatform prop is passed.
    Object.defineProperty(window.navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    });
    expect(await shareLink(canonical, window.navigator)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(canonical);
    const view = render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage roster={[]} event={event(6)} />
      </I18nextProvider>
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: en.matches.detail.share }));
    expect(screen.getByText(en.matches.detail.copied)).toBeTruthy();
    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage roster={[]} event={event(7)} />
      </I18nextProvider>
    );
    expect(screen.queryByText(en.matches.detail.copied)).toBeNull();
  });
  it('shows the link to copy by hand only when sharing and copying both fail', async () => {
    const share = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('NotAllowed'));
    const writeText = vi
      .fn<(text: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValue(undefined);
    const link = `${window.location.origin}/matches/${event(14).event_id}`;
    const user = userEvent.setup();
    Object.defineProperty(window.navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    });
    mount(event(14));
    expect(screen.queryByText(link)).toBeNull();
    await user.click(screen.getByRole('button', { name: en.matches.detail.share }));
    expect(screen.getByRole('alert').textContent).toContain(link);
    await user.click(screen.getByRole('button', { name: en.matches.detail.share }));
    expect(screen.getByText(en.matches.detail.copied)).toBeTruthy();
    expect(screen.queryByText(link)).toBeNull();
  });
  it('treats a closed share sheet as a choice, not a failure', async () => {
    const dismissed = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const writeText = vi.fn<(text: string) => Promise<void>>();
    await expect(
      shareLink('https://example.test', {
        share: () => Promise.reject(dismissed),
        clipboard: { writeText }
      })
    ).resolves.toBe('dismissed');
    expect(writeText).not.toHaveBeenCalled();
  });
});
