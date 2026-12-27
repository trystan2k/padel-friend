/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chip } from '../src/components/ui/Chip/Chip';
import { ChipRow } from '../src/components/ui/ChipRow/ChipRow';

afterEach(cleanup);

describe('ChipRow', () => {
  it('keeps the rendered element and brings the focused chip into view', () => {
    const onFocus = vi.fn<() => void>();
    render(
      <ChipRow render={<nav />} aria-label="Filters" onFocus={onFocus}>
        <Chip selected={false}>Today</Chip>
        <Chip selected>Friendly</Chip>
      </ChipRow>
    );
    expect(screen.getByRole('navigation', { name: 'Filters' }).children).toHaveLength(2);
    const chip = screen.getByRole('button', { name: 'Friendly' });
    const scroll = vi.fn<(options: ScrollIntoViewOptions) => void>();
    chip.scrollIntoView = scroll;
    fireEvent.focus(chip);
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', inline: 'nearest' });
    expect(onFocus).toHaveBeenCalledTimes(1);
  });
});
