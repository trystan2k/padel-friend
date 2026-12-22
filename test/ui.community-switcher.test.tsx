/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommunitySwitcher } from '../src/components/ui/CommunitySwitcher/CommunitySwitcher';

afterEach(cleanup);

const communities = [
  { id: 'a', name: 'alpha Club' },
  { id: 'b', name: 'Beta Club' }
];

describe('CommunitySwitcher', () => {
  it('names the combobox and shows the initial and name of the selection', () => {
    render(
      <CommunitySwitcher label="Switch" communities={communities} value="a" onSelect={() => {}} />
    );
    const trigger = screen.getByRole('combobox', { name: 'Switch' });
    expect(trigger.textContent).toContain('alpha Club');
    expect(trigger.querySelector('[aria-hidden="true"]')?.textContent).toBe('A');
  });

  it('reports only a change of community', async () => {
    const onSelect = vi.fn<(id: string) => void>();
    render(
      <CommunitySwitcher label="Switch" communities={communities} value="a" onSelect={onSelect} />
    );
    const open = () =>
      fireEvent.click(screen.getByRole('combobox', { name: 'Switch' }), { detail: 0 });
    const pick = async (name: string) => {
      open();
      const option = await screen.findByRole('option', { name });
      fireEvent.pointerDown(option, { pointerType: 'mouse' });
      fireEvent.click(option);
    };
    await pick('alpha Club');
    expect(onSelect).not.toHaveBeenCalled();
    await pick('Beta Club');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('b');
  });
});
