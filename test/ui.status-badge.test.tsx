/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { StatusBadge } from '../src/components/ui/StatusBadge/StatusBadge';
import type { StatusBadgeTone } from '../src/components/ui/StatusBadge/StatusBadge';
afterEach(cleanup);

const tones: StatusBadgeTone[] = [
  'positive',
  'highlight',
  'neutral',
  'muted',
  'warning',
  'danger',
  'guest',
  'provisional'
];
it('renders each presentation tone', () => {
  for (const tone of tones) {
    const { unmount } = render(<StatusBadge tone={tone}>{tone}</StatusBadge>);
    expect(screen.getByText(tone).tagName).toBe('SPAN');
    expect(screen.getByText(tone).className).not.toBe('');
    unmount();
  }
  const { container } = render(<StatusBadge>default</StatusBadge>);
  expect(container.querySelector('span')?.className).not.toBe('');
});
it('renders translated children in span and emphasis remains strong', () => {
  const { rerender } = render(<StatusBadge tone="danger">Translated</StatusBadge>);
  expect(screen.getByText('Translated').tagName).toBe('SPAN');
  rerender(<StatusBadge appearance="emphasis">Label</StatusBadge>);
  expect(screen.getByText('Label').tagName).toBe('STRONG');
});
it('owns notification summary appearance', () => {
  render(<StatusBadge appearance="summary">3 unread</StatusBadge>);
  expect(screen.getByText('3 unread').tagName).toBe('SPAN');
  expect(screen.getByText('3 unread').className).not.toBe('');
});
it('gives the provisional tone the warning look and highlight its own', () => {
  const classOf = (tone: StatusBadgeTone) => {
    const { container, unmount } = render(<StatusBadge tone={tone}>{tone}</StatusBadge>);
    const className = container.querySelector('span')?.className;
    unmount();
    return className;
  };
  expect(classOf('provisional')).toBe(classOf('warning'));
  expect(classOf('highlight')).not.toBe(classOf('positive'));
});
it.each(['badge', 'emphasis'] as const)(
  'puts a decorative icon before the %s label',
  (appearance) => {
    render(
      <StatusBadge appearance={appearance} tone="highlight" icon="star">
        Ranked
      </StatusBadge>
    );
    const pill = screen.getByText('Ranked');
    const icon = pill.querySelector('svg');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(pill.firstElementChild?.contains(icon)).toBe(true);
    expect(pill.textContent).toBe('Ranked');
  }
);
