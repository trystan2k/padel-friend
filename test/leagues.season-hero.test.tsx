// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seasonProgress } from '../src/features/leagues/season-progress';
import { SeasonHero } from '../src/features/leagues/SeasonHero';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const season = { startsOn: '2026-08-01', endsOn: '2026-08-10', timezone: 'Europe/Madrid' } as const;
const at = (instant: string, range: Parameters<typeof seasonProgress>[0] = season) =>
  seasonProgress(range, new Date(instant));

describe('seasonProgress', () => {
  it('is clamped before the start and after the end', () => {
    expect(at('2026-07-01T12:00:00Z')).toEqual({ progress: 0, daysLeft: 40 });
    expect(at('2026-09-01T12:00:00Z')).toEqual({ progress: 1, daysLeft: 0 });
  });

  it('counts both ends as days', () => {
    expect(at('2026-08-01T12:00:00Z')).toEqual({ progress: 0.1, daysLeft: 9 });
    expect(at('2026-08-10T12:00:00Z')).toEqual({ progress: 1, daysLeft: 0 });
  });

  it('follows the League calendar, not the clock of the reader', () => {
    // 23:00 UTC on 31 July is already 1 August in Madrid.
    expect(at('2026-07-31T23:00:00Z').progress).toBe(0.1);
  });

  it('handles a season of one day', () => {
    const day = { ...season, endsOn: season.startsOn };
    expect(at('2026-07-31T12:00:00Z', day).progress).toBe(0);
    expect(at('2026-08-01T12:00:00Z', day)).toEqual({ progress: 1, daysLeft: 0 });
  });
});

describe('SeasonHero', () => {
  const full = { start: '1 Aug', end: '20 Dec', left: '12 weeks left', summary: 'From 1 Aug.' };

  it('names the League in a heading and reads the season as a sentence', () => {
    render(
      <SeasonHero
        name="Autumn League"
        badge={<span>Active</span>}
        figure="#2"
        label="of 12 players"
        detail="1 win behind Carlos"
        season={{ ...full, progress: 0.4 }}
        action={<a href="/standings">Open standings</a>}
      />
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Autumn League' })).toBeTruthy();
    expect(screen.getByText('From 1 Aug.').closest('[aria-hidden]')).toBeNull();
    expect(screen.getByText('12 weeks left').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Open standings' })).toBeTruthy();
  });

  it.each([
    [-1, '0%'],
    [0.4123, '41.23%'],
    [2, '100%']
  ])('draws progress %d as %s of the bar', (progress, width) => {
    const { container } = render(<SeasonHero label="x" season={{ ...full, progress }} />);
    const played = container.querySelector<HTMLElement>('[aria-hidden="true"] span');
    expect(played?.getAttribute('style')).toContain(width);
  });

  it.each([
    [400, null],
    [240, 'true']
  ])('in a %dpx row, puts the time left on its own line: %s', (width, stacked) => {
    // jsdom lays nothing out: each text is 110px, in a row of `width`.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(110);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    render(<SeasonHero label="x" season={{ ...full, progress: 0.4 }} />);
    const row = screen.getByText('12 weeks left').parentElement!.parentElement!;
    expect(row.getAttribute('data-stacked')).toBe(stacked);
  });

  it('centres the time left between two dates that share the free space', () => {
    const source = readFileSync('src/features/leagues/season-hero.styles.ts', 'utf8');
    expect(source).toMatch(/\n {2}start: \{ flexGrow: 1 \}/);
    expect(source).toMatch(/\n {2}end: \{ flexGrow: 1, textAlign: 'end' \}/);
    expect(source).not.toContain('marginInlineStart');
  });

  it('shows only the start without an end date, and no name row or figure unless given', () => {
    const { container } = render(
      <SeasonHero label="No place yet" season={{ start: 'Started 1 Sep' }} />
    );
    expect(screen.getByText('Started 1 Sep').closest('[aria-hidden]')).toBeNull();
    expect(container.querySelector('[aria-hidden]')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.textContent).not.toContain('#');
  });
});
