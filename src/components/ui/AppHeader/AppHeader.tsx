import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import brandIcon from '../../../../docs/design/padel-friends-app-icon.png';
import { styles } from './app-header.styles';
import { stickyHeaderStyles as sticky } from '../StickyHeader/sticky-header.styles';
import { useStickyHeader } from '../StickyHeader/use-sticky-header';

type AppHeaderProps = {
  /** Localized wordmark; it names the app, so the logo is decorative. */
  brand: string;
  /** 'div' when the page already provides the header landmark, or the brand sits inside main. */
  as?: 'header' | 'div';
  /** False where no locale and theme controls float over the row, so the wordmark gets its width. */
  controls?: boolean;
  xstyle?: StyleXStyles;
};

/** Brand row of the public and welcome screens. */
export function AppHeader({ brand, as: Root = 'header', controls = true, xstyle }: AppHeaderProps) {
  const { ref, scrolled } = useStickyHeader<HTMLDivElement>();
  return (
    <Root
      ref={ref}
      {...stylex.props(styles.header, sticky.header, scrolled && sticky.scrolled, xstyle)}
    >
      <div {...stylex.props(styles.brand, controls && styles.beforeControls)}>
        <img src={brandIcon} alt="" aria-hidden="true" {...stylex.props(styles.logo)} />
        <span>{brand}</span>
      </div>
    </Root>
  );
}
