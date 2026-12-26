import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './icon-button.styles';

export type IconButtonAppearance = {
  /** The accessible name. Include what the badge counts: the badge itself is not announced. */
  label: string;
  icon: ReactNode;
  badge?: ReactNode;
  /** `md` 48px (default); `sm` 44px, for the app header. */
  size?: 'md' | 'sm';
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

export function iconButtonProps({ size = 'md', xstyle }: IconButtonAppearance) {
  return stylex.props(styles.button, styles[size], controlStyles.focusRing, xstyle);
}

export function iconButtonContent({ icon, badge }: Pick<IconButtonAppearance, 'icon' | 'badge'>) {
  return (
    <>
      <span aria-hidden="true" {...stylex.props(styles.icon)}>
        {icon}
      </span>
      {badge !== undefined && badge !== null && (
        <span aria-hidden="true" {...stylex.props(styles.badge)}>
          {badge}
        </span>
      )}
    </>
  );
}
