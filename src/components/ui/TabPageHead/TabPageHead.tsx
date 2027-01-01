import * as stylex from '@stylexjs/stylex';
import type { ReactNode, Ref } from 'react';
import { CommunityHeading, CommunitySwitcher } from '../CommunitySwitcher/CommunitySwitcher';
import { styles } from './tab-page-head.styles';

type TabPageHeadProps = {
  /** The page's `h1`: the page title, or the community name. */
  title: string;
  /** Makes the `h1` focusable from code. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** The page views: a `SegmentedNav`. */
  children: ReactNode;
} & (
  | {
      variant?: 'page';
      /** Ends the title row, and moves under the title when both do not fit. */
      switcher?: ReactNode;
      communities?: never;
      action?: never;
    }
  | {
      variant: 'community';
      /** With more than one community the title is also the switcher; else it is plain text. */
      communities?: {
        label: string;
        items: readonly { id: string; name: string }[];
        value: string;
        onSelect: (communityId: string) => void;
      };
      /** An icon button at the end of the title row. */
      action?: ReactNode;
      switcher?: never;
    }
);

/** Head of a tab root (frame X6LfW5, variants `page` and `community`). */
export function TabPageHead({
  title,
  titleRef,
  variant = 'page',
  switcher,
  communities,
  action,
  children
}: TabPageHeadProps) {
  const community = variant === 'community';
  const choice = communities && communities.items.length > 1 ? communities : undefined;
  return (
    <div {...stylex.props(styles.head)}>
      <div {...stylex.props(styles.row, community && styles.communityRow)}>
        <h1
          ref={titleRef}
          tabIndex={titleRef ? -1 : undefined}
          // The switcher's own label and value would otherwise make up the heading's name.
          aria-label={choice ? title : undefined}
          {...stylex.props(styles.title, community && styles.communityTitle)}
        >
          {!community && title}
          {community &&
            (choice ? (
              <CommunitySwitcher
                look="heading"
                label={choice.label}
                communities={choice.items}
                value={choice.value}
                onSelect={choice.onSelect}
              />
            ) : (
              <CommunityHeading name={title} />
            ))}
        </h1>
        {switcher && <div {...stylex.props(styles.switcher)}>{switcher}</div>}
        {action}
      </div>
      {children}
    </div>
  );
}
