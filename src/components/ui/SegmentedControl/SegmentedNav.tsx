import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactElement } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './segmented-control.styles';

export type SegmentNavItem = {
  key: string;
  label: string;
  current: boolean;
  /** The router `Link` of the destination, without children or styles. */
  render: ReactElement<Record<string, unknown>>;
};

function NavSegment({ label, current, render }: Omit<SegmentNavItem, 'key'>) {
  return useRender({
    render,
    props: {
      ...stylex.props(styles.segment, controlStyles.focusRing),
      'aria-current': current ? 'page' : undefined,
      children: label
    }
  });
}

/** The segmented look for switching between pages: a `nav` of links. */
export function SegmentedNav({
  label,
  items,
  xstyle
}: {
  label: string;
  items: readonly SegmentNavItem[];
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
}) {
  return (
    <nav aria-label={label} {...stylex.props(styles.track, xstyle)}>
      {items.map(({ key, ...item }) => (
        <NavSegment key={key} {...item} />
      ))}
    </nav>
  );
}
