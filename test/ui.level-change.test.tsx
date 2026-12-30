// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LevelChange } from '../src/components/ui/LevelChange/LevelChange';
import { levelRuler } from '../src/components/ui/LevelChange/level-ruler';

afterEach(cleanup);

describe('levelRuler', () => {
  it.each([
    [3.76, 3.82, 3.5, 4],
    [3.48, 3.76, 3, 4],
    [3.82, 3.76, 3.5, 4],
    [3.5, 3.5, 3.5, 4],
    [3.5, 4, 3.5, 4],
    [0, 0, 0, 0.5],
    [7, 7, 6.5, 7],
    [0, 7, 0, 7],
    [3.2, 3.2, 3, 3.5]
  ])('%f to %f spans %f–%f', (before, after, start, end) => {
    expect(levelRuler(before, after)).toMatchObject({ start, end });
  });

  it('places the markers as percentages of the track', () => {
    expect(levelRuler(3.76, 3.82)).toMatchObject({ from: 52, to: 64 });
    expect(levelRuler(7, 7)).toMatchObject({ from: 100, to: 100 });
    expect(levelRuler(0, 7)).toMatchObject({ from: 0, to: 100 });
  });
});

function renderChange(before: number, after: number, locale = 'en') {
  return render(
    <LevelChange
      label="Your level"
      before={before}
      after={after}
      locale={locale}
      noChangeLabel="No change"
      summary="Level sentence"
    />
  );
}

const markers = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-marker]')].map((node) => node.getAttribute('data-marker'));

describe('LevelChange', () => {
  it('shows a rise with a signed number and leaves assistive technology one sentence', () => {
    const { container } = renderChange(3.76, 3.82);
    expect(screen.getByText('+0.06').querySelector('svg')).not.toBeNull();
    expect(screen.getByText('3.5')).toBeTruthy();
    expect(screen.getByText('4.0')).toBeTruthy();
    expect(markers(container)).toEqual(['previous', 'updated']);
    const readable = [...container.firstElementChild!.children].filter(
      (node) => node.getAttribute('aria-hidden') !== 'true'
    );
    expect(readable.map((node) => node.textContent)).toEqual(['Level sentence']);
  });

  it('shows a fall with its sign and the locale decimal mark', () => {
    renderChange(3.82, 3.76, 'es');
    expect(screen.getByText('−0,06')).toBeTruthy();
    expect(screen.getByText('3,82')).toBeTruthy();
  });

  it('says no change and draws one marker', () => {
    const { container } = renderChange(3.76, 3.76);
    expect(screen.getByText('No change').querySelector('svg')).toBeNull();
    expect(markers(container)).toEqual(['updated']);
  });
});
