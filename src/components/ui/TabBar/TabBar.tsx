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
  const list = useRef<HTMLUListElement>(null);
  const tabs = items.filter((item) => !item.primary);
  const activeKey = tabs.find((item) => item.active)?.key;

  // A scrolled row (large text) keeps the current tab in view. The observer also reports once on
  // observe, and again when the text size, the language or the width changes the row.
  useEffect(() => {
    const row = list.current;
    const active = row?.querySelector(`[data-tab="${activeKey}"] > *`);
    if (!row || !active) return undefined;
    // jsdom has no scrollIntoView.
    const reveal = () => active.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (typeof ResizeObserver === 'undefined') {
      reveal();
      return undefined;
    }
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    return () => observer.disconnect();
  }, [activeKey]);

  return (
    <>
      <div aria-hidden="true" {...stylex.props(s.clearance)}>
        <div data-label={tabs[0]?.label} {...stylex.props(s.tab, s.clearanceLabel)}>
          <span {...stylex.props(s.indicator)} />
        </div>
      </div>
      <nav data-app-nav aria-label={label} {...stylex.props(s.bar)}>
        <ul ref={list} {...stylex.props(s.list)}>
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
