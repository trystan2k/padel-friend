/** @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CourtSeats } from '../src/components/ui/CourtSeats/CourtSeats';

afterEach(cleanup);

const seats = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[data-seat]'), (seat) => seat.getAttribute('data-seat'));

describe('CourtSeats', () => {
  it.each([0, 1, 2, 3, 4] as const)('fills %i of four seats in order', (taken) => {
    const { container } = render(<CourtSeats taken={taken} />);
    expect(seats(container)).toEqual(
      Array.from({ length: 4 }, (_, index) => (index < taken ? 'taken' : 'free'))
    );
  });
  it('marks the first seat as the own one, and is hidden from assistive technology', () => {
    const { container } = render(<CourtSeats taken={2} you />);
    expect(seats(container)).toEqual(['self', 'taken', 'free', 'free']);
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });
});
