// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TabPageHead } from '../src/components/ui/TabPageHead/TabPageHead';

afterEach(cleanup);

const items = [
  { id: 'n', name: 'Northside Padel' },
  { id: 's', name: 'South Club' }
];

describe('TabPageHead', () => {
  it('shows the title, the switcher and the views', () => {
    render(
      <TabPageHead title="Matches" switcher={<button type="button">Club</button>}>
        <nav>Views</nav>
      </TabPageHead>
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Matches' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Club' })).toBeTruthy();
    expect(screen.getByRole('navigation')).toBeTruthy();
  });

  it('makes the community name a heading with the switcher inside it', async () => {
    const onSelect = vi.fn<(id: string) => void>();
    render(
      <TabPageHead
        variant="community"
        title="Northside Padel"
        communities={{ label: 'Your communities', items, value: 'n', onSelect }}
        action={<a href="/settings">Settings</a>}
      >
        <nav>Views</nav>
      </TabPageHead>
    );
    const heading = screen.getByRole('heading', { level: 1, name: 'Northside Padel' });
    const trigger = screen.getByRole('combobox', { name: 'Your communities' });
    expect(heading.contains(trigger)).toBe(true);
    expect(heading.querySelector('div')).toBeNull();
    expect(trigger.querySelector('button, a')).toBeNull();
    expect(heading.contains(screen.getByRole('link', { name: 'Settings' }))).toBe(false);
    fireEvent.click(trigger, { detail: 0 });
    const option = await screen.findByRole('option', { name: 'South Club' });
    fireEvent.pointerDown(option, { pointerType: 'mouse' });
    fireEvent.click(option);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('s');
  });

  it.each([
    ['one community', { label: 'Your communities', items: items.slice(0, 1), value: 'n' }],
    ['no list', undefined]
  ])('is plain text with %s', (_, choice) => {
    render(
      <TabPageHead
        variant="community"
        title="Northside Padel"
        communities={choice && { ...choice, onSelect: () => {} }}
      >
        <nav>Views</nav>
      </TabPageHead>
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Northside Padel' })).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
