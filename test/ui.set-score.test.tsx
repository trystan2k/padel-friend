/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SetScore, type SetScoreHandle } from '../src/components/ui/SetScore/SetScore';

afterEach(cleanup);

type Props = Partial<Parameters<typeof SetScore>[0]> & { initial?: [number, number] };

function Harness({ initial = [0, 0], ...props }: Props) {
  const [games, setGames] = useState(initial);
  const pair = (index: 0 | 1, name: string) => ({
    key: name,
    name,
    value: games[index],
    onChange: (value: number) =>
      setGames((now) => (index === 0 ? [value, now[1]] : [now[0], value])),
    label: `Games for ${name} in set 1`,
    addLabel: `Add a game for ${name} in set 1`,
    removeLabel: `Remove a game for ${name} in set 1`
  });
  return (
    <>
      <SetScore label="Set 1" pairs={[pair(0, 'us'), pair(1, 'them')]} {...props} />
      <button type="button">Next</button>
    </>
  );
}

const field = (name: 'us' | 'them') =>
  screen.getByRole<HTMLInputElement>('textbox', { name: `Games for ${name} in set 1` });
const button = (verb: 'Add' | 'Remove', name = 'us') =>
  screen.getByRole<HTMLButtonElement>('button', { name: `${verb} a game for ${name} in set 1` });

describe('SetScore', () => {
  it('steps the lower number back only while the set is right', () => {
    const view = render(<Harness initial={[6, 4]} />);
    const behind = field('them').className;
    expect(behind).not.toBe(field('us').className);
    view.unmount();
    render(<Harness initial={[6, 4]} error="Wrong" />);
    expect(field('them').className).toBe(field('us').className);
  });

  it('is a group named by the set, filled with buttons within 0 and 7', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.getByRole('group', { name: 'Set 1' })).toBeTruthy();
    expect(button('Remove').disabled).toBe(true);
    await user.click(button('Add'));
    expect(field('us').value).toBe('1');
    await user.click(button('Remove'));
    expect(field('us').value).toBe('0');
    for (let games = 0; games < 8; games += 1) await user.click(button('Add'));
    expect(field('us').value).toBe('7');
    expect(button('Add').disabled).toBe(true);
    expect(field('them').value).toBe('0');
  });

  it('is filled by typing and arrow keys, and keeps the value in range', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.clear(field('us'));
    await user.type(field('us'), '6');
    await user.tab();
    expect(field('us').value).toBe('6');
    await user.clear(field('them'));
    await user.type(field('them'), '9');
    await user.tab();
    expect(field('them').value).toBe('7');
    field('us').focus();
    await user.keyboard('{ArrowDown}');
    expect(field('us').value).toBe('5');
  });

  it('marks both fields invalid, describes them with the message and announces it', () => {
    const { rerender } = render(<Harness />);
    expect(field('us').getAttribute('aria-invalid')).toBeNull();
    expect(field('us').getAttribute('aria-describedby')).toBeNull();
    const live = screen
      .getByRole('group', { name: 'Set 1' })
      .querySelector('[aria-live="polite"]')!;
    expect(live.textContent).toBe('');

    rerender(<Harness error="6–5 is not finished." />);
    expect(live.textContent).toBe('6–5 is not finished.');
    for (const name of ['us', 'them'] as const) {
      expect(field(name).getAttribute('aria-invalid')).toBe('true');
      const described = field(name).getAttribute('aria-describedby')!;
      expect(document.getElementById(described)?.textContent).toBe('6–5 is not finished.');
    }
  });

  it('offers the action only next to a message', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn<() => void>();
    const errorAction = { label: 'We stopped here', onClick };
    const { rerender } = render(<Harness errorAction={errorAction} />);
    expect(screen.queryByRole('button', { name: 'We stopped here' })).toBeNull();
    rerender(<Harness errorAction={errorAction} error="Not finished." />);
    await user.click(screen.getByRole('button', { name: 'We stopped here' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('focuses the first field and reports leaving the whole set only', async () => {
    const user = userEvent.setup();
    const onBlur = vi.fn<() => void>();
    const ref = createRef<SetScoreHandle>();
    render(<Harness ref={ref} onBlur={onBlur} />);
    ref.current!.focus();
    expect(document.activeElement).toBe(field('us'));
    await user.tab();
    expect(document.activeElement).toBe(field('them'));
    expect(onBlur).not.toHaveBeenCalled();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Next' }));
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});

// jsdom has no layout: the style source is the contract.
describe('SetScore with a wrong set', () => {
  const source = readFileSync('src/components/ui/SetScore/set-score.styles.ts', 'utf8');
  const style = (key: string) =>
    new RegExp(`\\n  ${key}: \\{[\\s\\S]*?\\n  \\}`).exec(source)?.[0] ?? '';

  // At 390px the content is only just wide enough for one row (frame u0j1tz).
  it('keeps the content as wide as a right set: the padding gives back the thicker border', () => {
    expect(style('root')).toContain("padding: 'var(--space-12)'");
    expect(style('root')).toContain("borderWidth: 'var(--border-width-sm)'");
    expect(style('invalid')).toContain("borderWidth: 'var(--border-width-md)'");
    expect(style('invalid')).toContain(
      "padding: 'calc(var(--space-12) - (var(--border-width-md) - var(--border-width-sm)))'"
    );
  });
});
