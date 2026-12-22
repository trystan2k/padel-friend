// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Notice, type NoticeTone } from '../src/components/ui/Notice/Notice';

afterEach(cleanup);

const glyph = (container: HTMLElement) =>
  container.querySelector('[aria-hidden="true"]')?.textContent;

describe('Notice', () => {
  it.each([
    ['neutral', 'i'],
    ['success', '✓'],
    ['warning', '!'],
    ['error', '!']
  ] satisfies [NoticeTone, string][])(
    'draws the %s glyph hidden from assistive tech',
    (tone, mark) => {
      const { container } = render(<Notice tone={tone}>Message</Notice>);
      expect(glyph(container)).toBe(mark);
      expect(screen.getByText('Message')).toBeTruthy();
    }
  );

  it('replaces the glyph and keeps it hidden', () => {
    const { container } = render(
      <Notice tone="success" glyph="✉">
        Sent
      </Notice>
    );
    expect(glyph(container)).toBe('✉');
  });

  it('has no role unless the caller sets one', () => {
    render(<Notice tone="error">Quiet</Notice>);
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    render(
      <Notice tone="error" role="alert" action={<button type="button">Retry</button>}>
        Failed
      </Notice>
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Failed');
    expect(alert.contains(screen.getByRole('button', { name: 'Retry' }))).toBe(true);
  });

  it('renders as another element and passes attributes through', () => {
    render(
      <Notice tone="neutral" render={<output />} data-testid="notice">
        Saved
      </Notice>
    );
    expect(screen.getByTestId('notice').tagName).toBe('OUTPUT');
  });
});
