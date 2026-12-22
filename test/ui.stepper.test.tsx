// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Stepper } from '../src/components/ui/Stepper/Stepper';

afterEach(cleanup);

describe('Stepper', () => {
  it('shows the label as the current step over decorative bars', () => {
    render(<Stepper current={2} total={3} label="Step 2 of 3 · Profile" data-testid="progress" />);
    expect(screen.getByText('Step 2 of 3 · Profile').getAttribute('aria-current')).toBe('step');
    const progress = screen.getByTestId('progress');
    expect(progress.getAttribute('aria-hidden')).toBe('true');
    expect(
      Array.from(progress.children, (bar) => bar.getAttribute('data-step-state'))
    ).toStrictEqual(['done', 'current', 'todo']);
  });
});
