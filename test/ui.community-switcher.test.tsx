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

  it('has a heading look made of phrasing content only', () => {
    const { container } = render(
      <CommunitySwitcher
        look="heading"
        label="Switch"
        communities={communities}
        value="b"
        onSelect={() => {}}
      />
    );
    expect(container.querySelector('div')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Switch' }).textContent).toContain('Beta Club');
  });

  it('offers no "all" item unless asked', async () => {
    render(
      <CommunitySwitcher label="Switch" communities={communities} value="a" onSelect={() => {}} />
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Switch' }), { detail: 0 });
    expect(await screen.findAllByRole('option')).toHaveLength(2);
  });

  it('shows the "all" item with an icon and reports it as null', async () => {
    const onSelect = vi.fn<(id: string | null) => void>();
    const view = (value: string | null) => (
      <CommunitySwitcher
        label="Switch"
        communities={communities}
        value={value}
        allItem={{ label: 'All communities' }}
        onSelect={onSelect}
      />
    );
    const { rerender } = render(view(null));
    const trigger = () => screen.getByRole('combobox', { name: 'Switch' });
    expect(trigger().textContent).toContain('All communities');
    expect(trigger().querySelector('[aria-hidden="true"] svg')).not.toBeNull();
    const pick = async (name: string) => {
      fireEvent.click(trigger(), { detail: 0 });
      const option = await screen.findByRole('option', { name });
      fireEvent.pointerDown(option, { pointerType: 'mouse' });
      fireEvent.click(option);
    };
    await pick('Beta Club');
    expect(onSelect).toHaveBeenLastCalledWith('b');
    rerender(view('b'));
    await pick('All communities');
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });
});
