/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { ProvisionalBadge } from '../src/components/ui/ProvisionalBadge/ProvisionalBadge';
import { createI18n, supportedLocales } from '../src/i18n/config';
import { MatchResultScoreboard } from '../src/features/matches/MatchResultScoreboard';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import pt from '../src/locales/pt-BR/translation.json';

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
