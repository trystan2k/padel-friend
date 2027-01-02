import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { RefreshStatusSlot } from '../../RefreshStatusProvider';
import brandIcon from '../../../../docs/design/padel-friends-app-icon.png';
import { styles } from './app-header.styles';
import { stickyHeaderStyles as sticky } from '../StickyHeader/sticky-header.styles';
import { useStickyHeader } from '../StickyHeader/use-sticky-header';

type AppHeaderProps = {
  /** Localized wordmark; it names the app, so the logo is decorative. */
  brand: string;
  /** 'div' when the page already provides the header landmark, or the brand sits inside main. */
  as?: 'header' | 'div';
  /**
   * Signed-in controls at the end of the row. Without them the brand leaves room for the floating
   * language and theme controls.
   */
  actions?: ReactNode;
  /** Steps the wordmark down on the smallest phones, for a header with two controls. */
  compact?: boolean;
  xstyle?: StyleXStyles;
};

/** Brand row: public and welcome screens, or signed-in screens when it carries `actions`. */
export function AppHeader({
  brand,
  as: Root = 'header',
  actions,
  compact = false,
  xstyle
}: AppHeaderProps) {
  const { ref, scrolled } = useStickyHeader<HTMLDivElement>();
  return (
    <>
      <Root
        ref={ref}
        {...stylex.props(styles.header, sticky.header, scrolled && sticky.scrolled, xstyle)}
      >
        <div
          {...stylex.props(
            styles.brand,
            !actions && styles.beforeControls,
            compact && styles.compact
          )}
        >
          <img src={brandIcon} alt="" aria-hidden="true" {...stylex.props(styles.logo)} />
          <span>{brand}</span>
        </div>
        {actions && <div {...stylex.props(styles.actions)}>{actions}</div>}
      </Root>
      {actions && <RefreshStatusSlot placement="wide" />}
    </>
  );
}
