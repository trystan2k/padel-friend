/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TabBar, type TabBarItem } from '../src/components/ui/TabBar/TabBar';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

function items(active: string): TabBarItem[] {
  return ['home', 'me'].map((key) => ({
    key,
    label: key,
    icon: 'house',
    active: key === active,
    render: createElement('a', { href: `/${key}` })
  }));
}

/** jsdom has no layout: records what would be scrolled and lets a test report a resize. */
function stubScrolling() {
  const scrolled: (string | null)[] = [];
  Element.prototype.scrollIntoView = function () {
    scrolled.push(this.getAttribute('href'));
  };
  const resizes: (() => void)[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        resizes.push(this.callback);
        this.callback();
      }
      disconnect() {
        resizes.splice(resizes.indexOf(this.callback), 1);
      }
    }
  );
  return { scrolled, resize: () => resizes.forEach((callback) => callback()) };
}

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

  it('sizes the clearance with a label that adds no text and no accessible name', () => {
    const { container } = render(<TabBar label="Main" items={items('home')} />);
    const clearance = container.firstElementChild;
    expect(clearance?.getAttribute('aria-hidden')).toBe('true');
    expect(clearance?.querySelector('[data-label]')?.getAttribute('data-label')).toBe('home');
    expect(clearance?.textContent).toBe('');
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getAllByText('home')).toHaveLength(1);
  });

  it('scrolls the active tab into view, again when the tab or the size changes', () => {
    const { scrolled, resize } = stubScrolling();
    const { rerender } = render(<TabBar label="Main" items={items('me')} />);
    expect(scrolled).toEqual(['/me']);
    resize();
    expect(scrolled).toEqual(['/me', '/me']);
    rerender(<TabBar label="Main" items={items('home')} />);
    expect(scrolled).toEqual(['/me', '/me', '/home']);
  });
});
