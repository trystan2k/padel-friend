/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TabBar, type TabBarItem } from '../src/components/ui/TabBar/TabBar';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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

/** jsdom has no layout: each tab gets a row position, and a test reports a resize. */
function stubLayout() {
  const layout = { rowOfLast: 0 };
  const tabs = () => [...document.querySelectorAll('[data-app-nav] li')];
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: Element) {
    return this === tabs().at(-1) ? layout.rowOfLast * 74 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: Element
  ) {
    return this.tagName === 'NAV' ? 81 + layout.rowOfLast * 74 : 70;
  });
  const resizes: (() => void)[] = [];
  const boxes: (string | undefined)[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {}
      observe(_target: Element, options?: ResizeObserverOptions) {
        boxes.push(options?.box);
        resizes.push(this.callback);
        this.callback();
      }
      disconnect() {
        resizes.splice(resizes.indexOf(this.callback), 1);
      }
    }
  );
  return { layout, boxes, resize: () => resizes.forEach((callback) => callback()) };
}

const published = () => document.documentElement.style.getPropertyValue('--tab-bar-height');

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

  it('publishes its height only while the tabs take two rows', () => {
    const { layout, resize } = stubLayout();
    const { unmount } = render(<TabBar label="Main" items={items('me')} />);
    expect(published()).toBe('');
    layout.rowOfLast = 1;
    resize();
    expect(published()).toBe('155px');
    layout.rowOfLast = 0;
    resize();
    expect(published()).toBe('');
    layout.rowOfLast = 1;
    resize();
    unmount();
    expect(published()).toBe('');
  });

  it('observes the border box, where a safe-area change shows', () => {
    const { boxes } = stubLayout();
    render(<TabBar label="Main" items={items('me')} />);
    expect(boxes).toEqual(['border-box']);
  });
});
