import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { ReactElement } from 'react';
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
  return (
    <>
      <div aria-hidden="true" {...stylex.props(s.clearance)} />
      <nav data-app-nav aria-label={label} {...stylex.props(s.bar)}>
        <ul {...stylex.props(s.list)}>
          {items.map(({ key, ...item }) => (
            <li key={key} {...stylex.props(s.item, item.primary && s.createItem)}>
              <Tab {...item} />
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
