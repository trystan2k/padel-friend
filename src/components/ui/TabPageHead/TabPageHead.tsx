import * as stylex from '@stylexjs/stylex';
import type { ReactNode, Ref } from 'react';
import { CommunityHeading } from '../CommunitySwitcher/CommunitySwitcher';
import { styles } from './tab-page-head.styles';

type TabPageHeadProps = {
  /** The page's `h1`: the page title, or the community name. */
  title: string;
  /** Makes the `h1` focusable from code. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** The page views: a `SegmentedNav`. */
  children: ReactNode;
  /**
   * `page`: ends the title row, and moves under the title when both do not fit. `community`: takes
   * the place of the title, which is then plain text without it. Its trigger has the `heading` look.
   */
  switcher?: ReactNode;
  variant?: 'page' | 'community';
};

/** Head of a tab root (frame X6LfW5, variants `page` and `community`). */
export function TabPageHead({
  title,
  titleRef,
  variant = 'page',
  switcher,
  children
}: TabPageHeadProps) {
  const community = variant === 'community';
  return (
    <div {...stylex.props(styles.head)}>
      <div {...stylex.props(styles.row, Boolean(switcher) && styles.withSwitcher)}>
        <h1
          ref={titleRef}
          tabIndex={titleRef ? -1 : undefined}
          // The switcher's own name would otherwise make up the heading's.
          aria-label={community && switcher ? title : undefined}
          {...stylex.props(styles.title, community && styles.communityTitle)}
        >
          {!community && title}
          {community && (switcher || <CommunityHeading name={title} />)}
        </h1>
        {!community && switcher && <div {...stylex.props(styles.switcher)}>{switcher}</div>}
      </div>
      {children}
    </div>
  );
}
