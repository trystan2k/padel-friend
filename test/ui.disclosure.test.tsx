/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { Disclosure } from '../src/components/ui/Disclosure/Disclosure';

afterEach(cleanup);

describe('Disclosure', () => {
  it('starts closed with a hidden chevron that turns when it opens', async () => {
    render(<Disclosure title="Match details">Court 3</Disclosure>);
    const trigger = screen.getByRole('button', { name: 'Match details' });
    const chevron = trigger.querySelector('[data-disclosure-chevron]')!;
    const content = screen.getByText('Court 3');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(content.closest('[hidden]')).toBeTruthy();
    expect(chevron.getAttribute('aria-hidden')).toBe('true');
    const closed = chevron.className;
    await userEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(content.closest('[hidden]')).toBeNull();
    expect(document.getElementById(trigger.getAttribute('aria-controls')!)?.contains(content)).toBe(
      true
    );
    expect(chevron.getAttribute('data-disclosure-chevron')).toBe('open');
    expect(chevron.className).not.toBe(closed);
  });

  it('opens and closes from the keyboard', async () => {
    render(<Disclosure title="Match details">Court 3</Disclosure>);
    const trigger = screen.getByRole('button', { name: 'Match details' });
    await userEvent.tab();
    expect(document.activeElement).toBe(trigger);
    await userEvent.keyboard('{Enter}');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    await userEvent.keyboard(' ');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
