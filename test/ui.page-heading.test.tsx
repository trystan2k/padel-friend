/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PageHeading } from '../src/components/ui/PageHeading/PageHeading';

afterEach(cleanup);

describe('PageHeading', () => {
  it('is the h1, with its text below, and takes focus from code', () => {
    const ref = createRef<HTMLHeadingElement>();
    render(<PageHeading title="Result sent" body="Waiting for them." headingRef={ref} />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Result sent' });
    expect(screen.getByText('Waiting for them.')).toBeTruthy();
    ref.current!.focus();
    expect(document.activeElement).toBe(heading);
  });
});
