/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProgressMeter } from '../src/components/ui/ProgressMeter/ProgressMeter';

afterEach(cleanup);

describe('ProgressMeter', () => {
  it('is a meter named by its label that announces the formatted value', () => {
    render(<ProgressMeter label="Reliability" value={76} valueText="76%" />);
    const meter = screen.getByRole('meter', { name: 'Reliability' });
    expect(meter.getAttribute('aria-valuenow')).toBe('76');
    expect(meter.getAttribute('aria-valuetext')).toBe('76%');
    expect(screen.getByText('76%')).toBeTruthy();
  });

  it.each([
    [-5, '0', '0%'],
    [0, '0', '0%'],
    [100, '100', '100%'],
    [140, '100', '100%']
  ])('clamps %s to the range', (value, now, width) => {
    render(<ProgressMeter label="Reliability" value={value} valueText="x%" />);
    const meter = screen.getByRole('meter');
    expect(meter.getAttribute('aria-valuenow')).toBe(now);
    const fill = meter.querySelector<HTMLElement>('[style*="width"][style*="height: inherit"]');
    expect(fill?.style.width).toBe(width);
  });

  it('honours a custom range', () => {
    render(<ProgressMeter label="Level" value={3} min={2} max={4} valueText="3.00" />);
    const meter = screen.getByRole('meter', { name: 'Level' });
    expect(meter.getAttribute('aria-valuemin')).toBe('2');
    expect(meter.getAttribute('aria-valuemax')).toBe('4');
  });
});
