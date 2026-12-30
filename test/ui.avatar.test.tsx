/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Avatar } from '../src/components/ui/Avatar/Avatar';

afterEach(cleanup);

const avatar = (container: HTMLElement) => container.firstElementChild;

describe('Avatar', () => {
  it.each([
    ['Ana Moreno', 'AM'],
    ['ana', 'A'],
    ['Maximiliano Alexander de la Fuente', 'MA'],
    ['🎾 Silva', '🎾S'],
    ['', '?'],
    [null, '?']
  ])('shows the initials of %s, hidden from assistive technology', (name, initials) => {
    const { container } = render(<Avatar name={name} />);
    expect(avatar(container)?.textContent).toBe(initials);
    expect(avatar(container)?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws a free place as a plus', () => {
    const { container } = render(<Avatar tone="open" />);
    expect(avatar(container)?.textContent).toBe('');
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it.each(['md', 'lg'] as const)('draws the %s place to take apart from a free one', (size) => {
    const look = (tone: 'open' | 'claim') => {
      const { container } = render(<Avatar tone={tone} size={size} />);
      expect(container.querySelector('svg')).not.toBeNull();
      return avatar(container)?.className;
    };
    expect(look('claim')).not.toBe(look('open'));
  });

  it('has a distinct look per tone and size', () => {
    const looks = new Set(
      (['player', 'self', 'court'] as const).flatMap((tone) =>
        (['md', 'lg'] as const).map((size) => {
          const { container } = render(<Avatar name="Ana" tone={tone} size={size} />);
          return avatar(container)?.className;
        })
      )
    );
    expect(looks.size).toBe(6);
  });
});

// jsdom has no layout: the style source is the contract.
describe('Avatar with enlarged text', () => {
  const source = readFileSync('src/components/ui/Avatar/avatar.styles.ts', 'utf8');

  it.each(['md', 'lg'])('grows the %s circle with its initials', (size) => {
    const style = new RegExp(`\\n  ${size}: \\{[^}]*\\}`).exec(source)?.[0] ?? '';
    expect(style).toContain(`minWidth: ${size}`);
    expect(style).toContain(`minHeight: ${size}`);
    // Fit-content keeps a column or grid parent from stretching the circle.
    expect(style).toContain("width: 'fit-content'");
    expect(style).toContain("height: 'fit-content'");
    expect(source).toContain("aspectRatio: '1'");
  });
});
