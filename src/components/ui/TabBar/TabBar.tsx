import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, type ReactElement } from 'react';
import { controlStyles } from '../control.styles';
import { Icon, type IconName } from '../Icon/Icon';
import { tabBarStyles as s } from './tab-bar.styles';

export type TabBarItem = {
  key: string;
  label: string;
  icon: IconName;
  active: boolean;
  /** The raised central action: icon only, named by its label, never current. */
  primary?: boolean;
  /** The router `Link` of the destination, without children or styles. */
  render: ReactElement<Record<string, unknown>>;
};

function Tab({ label, icon, active, primary = false, render }: Omit<TabBarItem, 'key'>) {
  return useRender({
    render,
    props: {
      ...stylex.props(
        primary ? s.create : s.tab,
        !primary && active && s.tabActive,
        controlStyles.focusRing
      ),
      'aria-label': primary ? label : undefined,
      'aria-current': !primary && active ? 'page' : undefined,
      children: (
        <>
          {primary ? (
            <span aria-hidden="true" {...stylex.props(s.createIcon)}>
              <Icon name={icon} />
            </span>
          ) : (
            <span aria-hidden="true" {...stylex.props(s.indicator, active && s.indicatorActive)}>
              <span {...stylex.props(s.icon)}>
                <Icon name={icon} />
              </span>
            </span>
          )}
          {!primary && label}
        </>
      )
    }
  });
}

/**
 * The fixed bottom navigation and the clearance that keeps content out from under it. Both step
 * aside on screens that mark themselves `data-app-chrome="hidden"`.
 */
export function TabBar({ label, items }: { label: string; items: readonly TabBarItem[] }) {
  const bar = useRef<HTMLElement>(null);
  const tabs = items.filter((item) => !item.primary);

  // A wrapped bar (large text) tells the page its height, so nothing ends up under it. The
  // observer reports on observe, and again when the text, the language or the width changes it.
  useEffect(() => {
    const nav = bar.current;
    if (!nav || typeof ResizeObserver === 'undefined') return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      const rows = nav.querySelectorAll('li');
      const first = rows[0];
      const last = rows[rows.length - 1];
      // Items are centred in their row, so only a lower row starts past the middle of the first.
      if (first && last && last.offsetTop > first.offsetTop + first.offsetHeight / 2)
        root.style.setProperty('--tab-bar-height', `${nav.offsetHeight}px`);
      else root.style.removeProperty('--tab-bar-height');
    });
    // The border box: a safe-area change moves only the padding.
    observer.observe(nav, { box: 'border-box' });
    return () => {
      observer.disconnect();
      root.style.removeProperty('--tab-bar-height');
    };
  }, []);

  return (
    <>
      <div aria-hidden="true" {...stylex.props(s.clearance)}>
        <div data-label={tabs[0]?.label} {...stylex.props(s.tab, s.clearanceLabel)}>
          <span {...stylex.props(s.indicator)} />
        </div>
      </div>
      <nav ref={bar} data-app-nav aria-label={label} {...stylex.props(s.bar)}>
        <ul {...stylex.props(s.list)}>
          {items.map(({ key, ...item }) => (
            <li key={key} data-tab={key} {...stylex.props(s.item, item.primary && s.createItem)}>
              <Tab {...item} />
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
