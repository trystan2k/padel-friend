// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, createRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SegmentedControl,
  type SegmentOption
} from '../src/components/ui/SegmentedControl/SegmentedControl';
import { SegmentedNav } from '../src/components/ui/SegmentedControl/SegmentedNav';

afterEach(cleanup);

type Side = 'LEFT' | 'RIGHT' | 'EITHER';
const options: SegmentOption<Side>[] = [
  { value: 'LEFT', label: 'Left' },
  { value: 'RIGHT', label: 'Right' },
  { value: 'EITHER', label: 'Either' }
];

function Harness({
  initial = null,
  onChange = () => {},
  ...props
}: {
  initial?: Side | null;
  onChange?: (value: Side) => void;
  disabled?: boolean;
  options?: SegmentOption<Side>[];
  firstOptionRef?: React.Ref<HTMLElement>;
}) {
  const [value, setValue] = useState<Side | null>(initial);
  return (
    <>
      <span id="side">Side</span>
      <span id="side-error">Choose a side</span>
      <SegmentedControl
        aria-labelledby="side"
        aria-describedby="side-error"
        options={options}
        {...props}
        value={value}
        onValueChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    </>
  );
}

const radios = () => screen.getAllByRole('radio');
const checked = () => radios().map((radio) => radio.getAttribute('aria-checked') === 'true');

describe('SegmentedControl', () => {
  it('names and describes the group and leaves every segment unchecked for null', () => {
    render(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'Side' })).toBeTruthy();
    expect(radios()[0]!.getAttribute('aria-describedby')).toBe('side-error');
    expect(checked()).toEqual([false, false, false]);
  });

  it('selects with a click and moves the selection with arrow keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(value: Side) => void>();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('radio', { name: 'Right' }));
    expect(checked()).toEqual([false, true, false]);
    await user.keyboard('{ArrowRight}');
    expect(checked()).toEqual([false, false, true]);
    expect(document.activeElement).toBe(radios()[2]);
    expect(onChange.mock.calls).toEqual([['RIGHT'], ['EITHER']]);
  });

  it('focuses the first option through firstOptionRef', () => {
    const ref = createRef<HTMLElement>();
    render(<Harness firstOptionRef={ref} />);
    ref.current?.focus();
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Left' }));
  });

  it('does not select a disabled option or anything in a disabled group', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(value: Side) => void>();
    const { rerender } = render(
      <Harness
        onChange={onChange}
        options={[{ ...options[0]!, disabled: true }, ...options.slice(1)]}
      />
    );
    await user.click(screen.getByRole('radio', { name: 'Left' }));
    expect(screen.getByRole('radio', { name: 'Left' }).getAttribute('aria-disabled')).toBe('true');
    rerender(<Harness onChange={onChange} disabled />);
    await user.click(screen.getByRole('radio', { name: 'Right' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('SegmentedNav', () => {
  it('renders named links and marks only the current page', () => {
    render(
      <SegmentedNav
        label="Matches"
        items={[
          // The label is the link's content, so the element comes without children.
          {
            key: 'open',
            label: 'Open',
            current: true,
            render: createElement('a', { href: '/open' })
          },
          {
            key: 'past',
            label: 'Past',
            current: false,
            render: createElement('a', { href: '/past' })
          }
        ]}
      />
    );
    expect(screen.getByRole('navigation', { name: 'Matches' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Past' }).hasAttribute('aria-current')).toBe(false);
    expect(screen.getByRole('link', { name: 'Past' }).getAttribute('href')).toBe('/past');
  });
});
