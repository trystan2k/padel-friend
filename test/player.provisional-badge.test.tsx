/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProvisionalBadge } from '../src/components/ui/ProvisionalBadge/ProvisionalBadge';
import { createI18n, supportedLocales } from '../src/i18n/config';
import { MatchResultScoreboard } from '../src/features/matches/MatchResultScoreboard';
import type { MatchRegistrationQueue } from '../src/features/matches/match-registration-model';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import pt from '../src/locales/pt-BR/translation.json';

vi.mock('../src/features/matches/match-registration.functions', () => ({
  submitMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  decideMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getMyMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  listMatchEventRegistrationRequests: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: vi.fn<() => Promise<void>>() })
}));
import { MatchRequestQueue } from '../src/features/matches/MatchRequestQueue';

afterEach(cleanup);
const wrap = (node: ReactNode, locale: 'en' | 'pt-BR' | 'es' = 'en') => (
  <I18nextProvider i18n={createI18n(locale)}>{node}</I18nextProvider>
);

describe('provisional badge', () => {
  it('renders visible localized text with a decorative icon in every locale', () => {
    const labels = { en: en, 'pt-BR': pt, es };
    for (const locale of supportedLocales) {
      const { container, unmount } = render(wrap(<ProvisionalBadge />, locale));
      const label = labels[locale].player.provisional.badge;
      expect(screen.getByText(label).textContent).toContain(label);
      // Not color-only: text plus an icon that stays out of the accessibility tree.
      expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      unmount();
    }
  });
});

describe('badge surfaces', () => {
  it('marks provisional requesters in the registration queue', () => {
    const queue: MatchRegistrationQueue = {
      event_id: 'e',
      accepted_count: 0,
      playing_count: 0,
      reserve_count: 0,
      reserve_not_playing_count: 0,
      maximum_registrations: 8,
      registration_cutoff_at: '2030-01-01T00:00:00Z',
      requests: [
        ['u1', 'Marta Silva', true],
        ['u2', 'Ana Real', false]
      ].map(([user_id, display_name, is_provisional]) => ({
        user_id: String(user_id),
        attempt_id: `a-${user_id}`,
        display_name: String(display_name),
        display_level: 3,
        is_provisional: Boolean(is_provisional),
        registration_source: 'member' as const,
        requested_at: '2029-12-01T00:00:00Z',
        eligible: true
      })),
      answered: []
    };
    render(wrap(<MatchRequestQueue eventId="e" queue={queue} />));
    expect(screen.getAllByText(en.player.provisional.badge)).toHaveLength(1);
  });

  it('marks provisional result players on the scoreboard', () => {
    const player = (user_id: string, display_name: string, is_provisional = false) => ({
      user_id,
      display_name,
      is_provisional
    });
    render(
      wrap(
        <MatchResultScoreboard
          proposal={{
            sets: [{ position: 1, team_a_games: 6, team_b_games: 4, completed: true }],
            teams: {
              team_a: [player('1', 'Marta Silva', true), player('2', 'Ana Real')],
              team_b: [player('3', 'Rui Santos'), player('4', 'Eva Costa')]
            }
          }}
        />
      )
    );
    const marked = screen.getAllByText((text) => text.includes(`(${en.player.provisional.badge})`));
    expect(marked.map((node) => node.textContent)).toEqual([
      `Marta Silva (${en.player.provisional.badge})`
    ]);
  });
});
