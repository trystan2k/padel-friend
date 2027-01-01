/** @vitest-environment jsdom */
import * as stylex from '@stylexjs/stylex';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef, type ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestCard } from '../src/components/ui/RequestCard/RequestCard';
import { styles } from '../src/components/ui/RequestCard/request-card.styles';
import { StatusBadge } from '../src/components/ui/StatusBadge/StatusBadge';

afterEach(cleanup);

type Open = Extract<ComponentProps<typeof RequestCard>, { state: 'open' }>;

const open = (overrides: Partial<Open> = {}): Open => ({
  state: 'open',
  avatarName: 'Mariana Costa',
  title: 'Mariana Costa',
  note: 'Asked 25 min ago',
  headingLevel: 3,
  level: { value: '3.60', label: 'level' },
  decline: {
    label: 'Decline',
    accessibleName: 'Decline request from Mariana',
    onClick: vi.fn<() => void>()
  },
  approve: {
    label: 'Approve',
    accessibleName: 'Approve request from Mariana',
    onClick: vi.fn<() => void>()
  },
  ...overrides
});

const button = (name: RegExp) => screen.getByRole('button', { name });

describe('RequestCard', () => {
  it('draws an open request as a list item with its heading, level, flags and fit line', () => {
    const headingRef = createRef<HTMLHeadingElement>();
    const props = open({
      headingRef,
      flags: [
        <StatusBadge key="a" tone="warning">
          Above 4.0
        </StatusBadge>,
        <StatusBadge key="b">Guest</StatusBadge>
      ],
      fit: { icon: 'scale', text: 'The group averages 3.73' }
    });
    render(<RequestCard {...props} />);

    expect(screen.getByRole('listitem').textContent).toContain('3.60 level');
    expect(screen.getByRole('heading', { level: 3, name: 'Mariana Costa' })).toBe(
      headingRef.current
    );
    for (const text of ['Asked 25 min ago', 'Above 4.0', 'Guest', 'The group averages 3.73'])
      expect(screen.getByText(text)).toBeTruthy();

    fireEvent.click(button(/^Approve request from Mariana$/));
    fireEvent.click(button(/^Decline request from Mariana$/));
    expect(props.approve?.onClick).toHaveBeenCalledOnce();
    expect(props.decline.onClick).toHaveBeenCalledOnce();
  });

  it('draws no flag row and no fit line when there are none', () => {
    const { container } = render(<RequestCard {...open({ flags: [false, null] })} />);
    // The head and the actions.
    expect(screen.getByRole('listitem').children).toHaveLength(2);
    expect(container.querySelector('svg')).toBeNull();
  });

  it.each(['0.00', '7.00'])('draws level %s', (value) => {
    render(<RequestCard {...open({ level: { value, label: 'level' } })} />);
    expect(screen.getByText(value)).toBeTruthy();
  });

  it('draws the words that replace a missing level, and the fallback of a missing name', () => {
    render(
      <RequestCard
        {...open({ avatarName: null, title: 'Player', level: { text: 'No level yet' } })}
      />
    );
    expect(screen.getByText('No level yet')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Player' })).toBeTruthy();
    expect(screen.getByText('?')).toBeTruthy();
    expect(screen.queryByText('level')).toBeNull();
  });

  it('announces why the last answer failed, above the actions', () => {
    render(<RequestCard {...open({ error: 'Could not save. Try again.' })} />);
    expect(screen.getByRole('alert').textContent).toContain('Could not save. Try again.');
  });

  it('offers Decline alone', () => {
    const { approve: _approve, ...props } = open();
    render(<RequestCard {...props} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(button(/Decline/).textContent).toBe('Decline');
  });

  it.each(['decline', 'approve'] as const)(
    'keeps focus on the pressed button while %s is saved and blocks both',
    (saving) => {
      const props = open();
      const view = render(<RequestCard {...props} />);
      const pressed = button(saving === 'approve' ? /Approve/ : /Decline/);
      pressed.focus();

      view.rerender(<RequestCard {...props} saving={saving} />);

      expect(document.activeElement).toBe(pressed);
      expect(pressed.getAttribute('aria-busy')).toBe('true');
      expect(pressed.querySelector('svg')).not.toBeNull();
      for (const control of screen.getAllByRole('button')) {
        expect(control.getAttribute('aria-disabled')).toBe('true');
        fireEvent.click(control);
      }
      expect(props.approve?.onClick).not.toHaveBeenCalled();
      expect(props.decline.onClick).not.toHaveBeenCalled();
    }
  );

  it('blocks both answers without progress when disabled', () => {
    const { container } = render(<RequestCard {...open({ disabled: true })} />);
    for (const control of screen.getAllByRole('button'))
      expect(control.getAttribute('aria-disabled')).toBe('true');
    expect(container.querySelector('svg, [aria-busy]')).toBeNull();
  });

  it.each([
    ['approved', 'Approved'],
    ['declined', 'Declined'],
    ['unavailable', 'Changed'],
    ['expired', 'Expired']
  ] as const)('draws the %s request as a heading, a note and one pill', (state, pill) => {
    const { container } = render(
      <RequestCard
        state={state}
        avatarName="Rafa Gómez"
        title="Rafa was answered"
        note="They have been told"
        headingLevel={2}
        pill={pill}
      />
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Rafa was answered' })).toBeTruthy();
    expect(screen.getByText('They have been told')).toBeTruthy();
    expect(screen.getByText(pill)).toBeTruthy();
    // The icon repeats what the pill says, so colour is not the only signal.
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps the same list item when a request is answered, and can still offer an action', () => {
    const view = render(<RequestCard {...open()} />);
    const item = screen.getByRole('listitem');
    const onClick = vi.fn<() => void>();

    view.rerender(
      <RequestCard
        state="unavailable"
        avatarName="Mariana Costa"
        title="Mariana can't be added"
        note="They no longer qualify"
        headingLevel={3}
        pill="Changed"
        action={{ label: 'Decline', accessibleName: 'Decline request from Mariana', onClick }}
      />
    );

    expect(screen.getByRole('listitem')).toBe(item);
    fireEvent.click(button(/^Decline request from Mariana$/));
    expect(onClick).toHaveBeenCalledOnce();
  });

  // Frames MNJjn and a3fWM: Decline waits at full strength, where the shared Button would fade it.
  it.each<[string, ComponentProps<typeof RequestCard>]>([
    ['an open card', open({ disabled: true })],
    ['a saving card', open({ saving: 'approve' })],
    [
      'a changed card',
      {
        state: 'unavailable',
        avatarName: 'Mariana Costa',
        title: "Mariana can't be added",
        note: 'They no longer qualify',
        headingLevel: 3,
        pill: 'Changed',
        action: {
          label: 'Decline',
          accessibleName: 'Decline request from Mariana',
          disabled: true,
          onClick: vi.fn<() => void>()
        }
      }
    ]
  ])('keeps a disabled Decline unfaded on %s, and still disabled', (_, props) => {
    render(<RequestCard {...props} />);

    const decline = button(/^Decline request from Mariana$/);
    const unfaded = stylex.props(styles.decline).className!.split(' ');
    expect([...decline.classList]).toEqual(expect.arrayContaining(unfaded));
    expect(decline.getAttribute('aria-disabled')).toBe('true');
  });
});
