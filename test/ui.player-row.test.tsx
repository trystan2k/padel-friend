/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PlayerRow } from '../src/components/ui/PlayerRow/PlayerRow';

afterEach(cleanup);

const level = { text: '3.82', spoken: 'level 3.82' };
const avatar = (container: HTMLElement) =>
  container.querySelector('[aria-hidden="true"]:not(:empty)');

describe('PlayerRow', () => {
  it('shows position, initials, name, note, badge, level and action in order', () => {
    const { container } = render(
      <PlayerRow
        position={2}
        name="Ana Moreno"
        note="Closed before a group filled"
        badge={<strong>Provisional</strong>}
        level={level}
        action={<button type="button">Remove</button>}
      />
    );
    expect(container.textContent).toBe(
      '2AMAna MorenoClosed before a group filledProvisional3.82level 3.82Remove'
    );
    expect(screen.getByText('3.82').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('level 3.82').getAttribute('aria-hidden')).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it.each([null, undefined])('draws no level and never 0 when it is %s', (missing) => {
    const { container } = render(<PlayerRow name="Ana" level={missing} />);
    expect(container.textContent).toBe('AAna');
  });

  it('takes the initials from the player when the row says "You"', () => {
    const { container } = render(<PlayerRow name="You" avatarName="Thiago Ramos" highlighted />);
    expect(avatar(container)?.textContent).toBe('TR');
  });

  it.each([
    ['', '?'],
    ['🎾 Silva', '🎾S']
  ])('shows the initials of the name "%s"', (avatarName, initials) => {
    const { container } = render(<PlayerRow name="Player" avatarName={avatarName} />);
    expect(avatar(container)?.textContent).toBe(initials);
  });

  it('marks the place to take by its text and a plus, apart from a free one', () => {
    const { container } = render(
      <>
        <PlayerRow tone="claim" name="Your place" />
        <PlayerRow tone="open" name="Free" />
      </>
    );
    const [claim, open] = container.querySelectorAll('svg');
    expect(claim?.parentElement?.parentElement?.className).not.toBe(
      open?.parentElement?.parentElement?.className
    );
    expect(screen.getByText('Your place')).toBeTruthy();
    expect(screen.getByText('Free')).toBeTruthy();
  });
});
