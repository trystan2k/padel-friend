/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { Disclosure } from '../src/components/ui/Disclosure/Disclosure';

afterEach(cleanup);

describe('Disclosure', () => {
  it('starts closed with a hidden chevron that turns when it opens', async () => {
    render(<Disclosure title="Match details">Court 3</Disclosure>);
    const details = screen.getByText('Match details').closest('details')!;
    const chevron = details.querySelector('summary [data-disclosure-chevron]')!;
    expect(details.open).toBe(false);
    expect(chevron.getAttribute('aria-hidden')).toBe('true');
    const closed = chevron.className;
    await userEvent.click(screen.getByText('Match details'));
    expect(details.open).toBe(true);
    await waitFor(() => expect(chevron.getAttribute('data-disclosure-chevron')).toBe('open'));
    expect(chevron.className).not.toBe(closed);
  });
});
