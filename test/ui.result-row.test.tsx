/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ResultRow } from '../src/components/ui/ResultRow/ResultRow';

afterEach(cleanup);

// ResultRow names the link from its title.
// oxlint-disable-next-line jsx-a11y/anchor-has-content, jsx-a11y/control-has-associated-label
const link = <a href="/matches/1" />;

describe('ResultRow', () => {
  it('is one link named by its title and described by meta, sets and level change', () => {
    render(
      <ResultRow
        outcome="won"
        letter="W"
        title="Won with Ana"
        meta="Sat 21 Sep · Ranked"
        sets={['6–4', '6–7 (5)', '10–8']}
        change={{ text: '+0.08', spoken: 'level up 0.08', gain: true }}
        render={link}
      />
    );
    const row = screen.getByRole('link', { name: 'Won with Ana' });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    const described = (row.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)
      .join(' | ');
    expect(described).toBe('Sat 21 Sep · Ranked | 6–4,6–7 (5),10–8+0.08level up 0.08');
    expect(screen.getByText('W').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('+0.08').getAttribute('aria-hidden')).toBe('true');
  });
  it('shows no score and no level change when there is none', () => {
    render(<ResultRow outcome="cancelled" title="Canceled" meta="Sat 21 Sep" render={link} />);
    const row = screen.getByRole('link', { name: 'Canceled', description: 'Sat 21 Sep' });
    expect(row.textContent).toBe('CanceledSat 21 Sep');
  });
  it('shows a loss with its own sign', () => {
    render(
      <ResultRow
        outcome="lost"
        letter="L"
        title="Lost with Pedro"
        meta="Sat"
        change={{ text: '−0.05', gain: false }}
        render={link}
      />
    );
    expect(screen.getByText('−0.05')).toBeTruthy();
  });
  it('shows a group number in the tile and the state after the sets', () => {
    const { rerender } = render(
      <ResultRow
        number={2}
        title="Maya & Leo"
        meta="beat Sofía & Max"
        sets={['6–2']}
        status={{ label: 'Confirmed', tone: 'positive' }}
        render={link}
      />
    );
    const row = screen.getByRole('link', { name: 'Maya & Leo' });
    expect(screen.getByText('2').getAttribute('aria-hidden')).toBe('true');
    expect(row.textContent).toBe('2Maya & Leobeat Sofía & Max6–2Confirmed');
    const neutral = screen.getByText('2').className;
    rerender(
      <ResultRow
        number={3}
        numberTone="amber"
        title="Nora & Iván"
        meta="vs Paula & Dani"
        status={{ label: 'Disputed', tone: 'warning' }}
        render={link}
      />
    );
    expect(screen.getByText('3').className).not.toBe(neutral);
    expect(
      screen.getByRole('link', { description: 'vs Paula & Dani Disputed' }).textContent
    ).toContain('Disputed');
  });
  it.each(['draw', 'won', 'lost'] as const)('shows the caller letter for %s', (outcome) => {
    render(<ResultRow outcome={outcome} letter="X" title="Title" meta="Meta" render={link} />);
    expect(screen.getByText('X')).toBeTruthy();
  });
  it.each(['incomplete', 'disputed', 'pending', 'awaiting', 'cancelled', 'reserve'] as const)(
    'shows an icon for %s',
    (outcome) => {
      const { container } = render(
        <ResultRow outcome={outcome} title="Title" meta="Meta" render={link} />
      );
      expect(container.querySelector('a > [aria-hidden="true"] svg')).not.toBeNull();
    }
  );
});
