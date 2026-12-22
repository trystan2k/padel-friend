import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { chromeStyles as styles } from './auth-chrome.styles';

export function AuthActionBar({
  children,
  xstyle
}: {
  children: ReactNode;
  xstyle?: StyleXStyles;
}) {
  return <div {...stylex.props(styles.actionBar, xstyle)}>{children}</div>;
}
