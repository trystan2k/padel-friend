/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { TabBar } from '../src/components/ui/TabBar/TabBar';

afterEach(cleanup);

describe('TabBar', () => {
  it('names the navigation and marks only the active tab current', () => {
    render(
      <TabBar
        label="Main"
        items={[
          {
            key: 'home',
            label: 'Home',
            icon: 'house',
            active: true,
            render: createElement('a', { href: '/dashboard' })
          },
          {
            key: 'create',
            label: 'Create',
            icon: 'plus',
            active: true,
            primary: true,
            render: createElement('a', { href: '/matches/create' })
          }
        ]}
      />
    );
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const home = within(nav).getByRole('link', { name: 'Home' });
    expect(home.getAttribute('aria-current')).toBe('page');
    const create = within(nav).getByRole('link', { name: 'Create' });
    expect(create.getAttribute('aria-current')).toBeNull();
    expect(create.textContent).toBe('');
  });
});
