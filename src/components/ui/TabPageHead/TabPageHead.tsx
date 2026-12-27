import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { styles } from './tab-page-head.styles';

type TabPageHeadProps = {
  /** The page's `h1`. */
  title: string;
  /** Ends the title row, and moves under the title when both do not fit. */
  switcher?: ReactNode;
  /** The page views: a `SegmentedNav`. */
  children: ReactNode;
};

/** Head of a tab root (frame X6LfW5, `title: page`). */
export function TabPageHead({ title, switcher, children }: TabPageHeadProps) {
  return (
    <div {...stylex.props(styles.head)}>
      <div {...stylex.props(styles.row)}>
        <h1 {...stylex.props(styles.title)}>{title}</h1>
        {switcher && <div {...stylex.props(styles.switcher)}>{switcher}</div>}
      </div>
      {children}
    </div>
  );
}
