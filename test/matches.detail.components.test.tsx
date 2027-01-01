/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerRow } from '../src/components/ui/PlayerRow/PlayerRow';
import { GroupCard } from '../src/features/matches/GroupCard';
import { GroupRow } from '../src/features/matches/GroupRow';
import { MatchHero } from '../src/features/matches/MatchHero';
import { PlaceCard } from '../src/features/matches/PlaceCard';
import { VenueCard } from '../src/features/matches/VenueCard';

afterEach(cleanup);

const nested = (container: HTMLElement) =>
  container.querySelector('a a, a button, button a, button button, label button, label a');

const places = [
  { label: 'Miguel', name: 'Miguel Ruiz' },
  { label: 'Sofía', name: 'Sofía Torres' }
] as const;

const hero = {
  headingId: 'match-detail-heading',
  date: 'Tomorrow, Sat 28 Sep',
  startsAt: '2026-09-28T10:30:00Z',
  time: '10:30',
  venue: 'Padel Indoor Madrid'
};

describe('MatchHero', () => {
  it('holds the start time and venue in one focusable heading', () => {
    const { container } = render(<MatchHero {...hero} />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('10:30 Padel Indoor Madrid');
    expect(heading.id).toBe('match-detail-heading');
    expect(heading.tabIndex).toBe(-1);
    expect(container.querySelector('time')?.getAttribute('datetime')).toBe(hero.startsAt);
    // Without the optional parts there is no court, list or second heading.
    expect(screen.queryAllByRole('heading')).toHaveLength(1);
    expect(screen.queryByRole('list')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('draws the venue as text, without a heading or start time, when it is not the page title', () => {
    const { container } = render(<MatchHero date={hero.date} venue={hero.venue} />);
    expect(screen.getByText(hero.venue).closest('p')).not.toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.querySelector('time')).toBeNull();
  });

  it('adds the pill, details, group on court and insight in order', () => {
    const { container } = render(
      <MatchHero
        {...hero}
        pill={<span>Ranked</span>}
        details="Until 12:00 · Autumn League"
        group={{
          title: 'Group 2',
          places: '2 places left',
          court: {
            list: 'Group 2 players',
            sides: [
              { places },
              {
                places: [
                  { free: true, claim: true, label: 'Your place' },
                  { free: true, label: 'Free' }
                ]
              }
            ]
          }
        }}
        insight={{ icon: 'scale', text: 'With you, the group averages 3.83' }}
      />
    );
    const text = container.textContent;
    const order = [
      'Tomorrow',
      'Ranked',
      '10:30',
      'Autumn League',
      'Group 2',
      '2 places left',
      'Miguel',
      'With you'
    ].map((part) => text.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(screen.getByRole('heading', { level: 2, name: 'Group 2' })).toBeTruthy();
    expect(
      within(screen.getByRole('list', { name: 'Group 2 players' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['Miguel', 'Sofía', 'Your place', 'Free']);
    expect(nested(container)).toBeNull();
  });

  it('draws set pairs with their balance line', () => {
    const player = (name: string, team: 'team_a' | 'team_b') => ({
      display_name: name,
      level: 3.5,
      is_self: false,
      pair: team
    });
    render(
      <MatchHero
        {...hero}
        group={{
          title: 'Group 1',
          court: {
            pairs: [
              [player('Ana', 'team_a'), player('Pedro', 'team_a')],
              [player('Carlos', 'team_b'), player('Laura', 'team_b')]
            ]
          }
        }}
      />
    );
    expect(screen.getAllByRole('list')).toHaveLength(2);
    expect(screen.getByText('home.nextMatch.evenMatch', { selector: 'p' })).toBeTruthy();
  });
});

describe('GroupRow', () => {
  it('is one link named by its title and described by every name and the places taken', () => {
    const { container } = render(
      <GroupRow
        title="Group 1 · 3.70"
        names={['Ana', 'Pedro', 'Carlos', 'Laura']}
        taken={4}
        seatsLabel="4 of 4 places taken"
        // oxlint-disable-next-line jsx-a11y/control-has-associated-label -- GroupRow supplies the content
        render={<a href="#group-1" />}
      />
    );
    const link = screen.getByRole('link', { name: 'Group 1 · 3.70' });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    const description = link
      .getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(description).toEqual(['Ana, Pedro, Carlos, Laura', '4 of 4 places taken']);
    expect(nested(container)).toBeNull();
  });
});

describe('GroupCard', () => {
  it('labels its section and list with the title', () => {
    render(
      <GroupCard title="Group 1" average="Average 3.70" level={2} id="group-1" focusable>
        <PlayerRow key="a" name="Ana" />
        <PlayerRow key="p" name="Pedro" />
      </GroupCard>
    );
    const list = screen.getByRole('list', { name: 'Group 1' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('region', { name: 'Group 1' }).id).toBe('group-1');
    expect(screen.getByRole('heading', { level: 2, name: 'Group 1' }).tabIndex).toBe(-1);
    expect(screen.getByText('Average 3.70')).toBeTruthy();
  });

  it('draws no average without one', () => {
    render(
      <GroupCard title="Group 1" level={3}>
        <PlayerRow name="Ana" />
      </GroupCard>
    );
    expect(screen.queryByText(/Average/u)).toBeNull();
  });
});

describe('VenueCard', () => {
  const venue = {
    name: 'Padel Indoor Madrid',
    address: 'Calle de Alcalá 120',
    photoUrl: 'https://example.test/court.jpg',
    directions: {
      href: 'https://maps.example.test/venue',
      label: 'Directions to Padel Indoor Madrid, opens a new tab'
    },
    level: 2
  } as const;

  it('shows a decorative photo and opens directions safely in a new tab', () => {
    const { container } = render(<VenueCard {...venue} />);
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
    const link = screen.getByRole('link', { name: venue.directions.label });
    expect(link.getAttribute('href')).toBe(venue.directions.href);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('heading', { level: 2, name: venue.name })).toBeTruthy();
    expect(screen.getByText(venue.address)).toBeTruthy();
    expect(nested(container)).toBeNull();
  });

  it('is only the name without a photo, address or directions', () => {
    const { container } = render(<VenueCard name="Club" level={2} />);
    expect(container.textContent).toBe('Club');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('removes a photo that fails to load, and tries a new one', () => {
    const { container, rerender } = render(<VenueCard {...venue} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    rerender(<VenueCard {...venue} photoUrl="https://example.test/other.jpg" />);
    expect(container.querySelector('img')).not.toBeNull();
  });

  it('removes a photo that had already failed before hydration', async () => {
    const decode = vi.fn<() => Promise<void>>(() => Promise.reject(new Error('broken')));
    const complete = vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: decode
    });
    try {
      const { container } = render(<VenueCard {...venue} />);
      await vi.waitFor(() => expect(container.querySelector('img')).toBeNull());
      expect(decode).toHaveBeenCalled();
    } finally {
      complete.mockRestore();
      Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
    }
  });
});

describe('PlaceCard', () => {
  it('is a labelled section with the court, its places and the action', () => {
    const { container } = render(
      <PlaceCard
        level={2}
        title="You're in Group 1"
        body="Your place is confirmed."
        mark={{ seats: { taken: 4, you: true, label: '4 of 4 places taken' } }}
        action={<button type="button">See your group</button>}
      />
    );
    expect(screen.getByRole('region', { name: "You're in Group 1" })).toBeTruthy();
    expect(container.querySelector('[data-seat="self"]')).not.toBeNull();
    expect(screen.getByText('4 of 4 places taken')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'See your group' })).toBeTruthy();
  });

  it.each([
    [{ tone: 'red', icon: 'user-x' }, '', 1],
    [{ tone: 'neutral', text: '2' }, '2', 0]
  ] as const)('marks the state with a decorative tile %o', (mark, text, icons) => {
    const { container } = render(<PlaceCard level={3} title="State" mark={mark} />);
    expect(container.textContent).toBe(`State${text}`);
    expect(container.querySelectorAll('svg')).toHaveLength(icons);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('can be a title alone', () => {
    const { container } = render(<PlaceCard level={2} title="You left this match" />);
    expect(container.textContent).toBe('You left this match');
  });
});
