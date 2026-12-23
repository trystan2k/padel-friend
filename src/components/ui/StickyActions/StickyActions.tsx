import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useImperativeHandle, useRef, type ComponentProps, type ReactNode } from 'react';
import { useRootScrollPadding } from '../StickyHeader/use-root-scroll-padding';
import { styles } from './sticky-actions.styles';

type StickyActionsProps = Omit<ComponentProps<'div'>, 'className' | 'style'> & {
  /** `footer` where the bar closes a page or form section. */
  as?: 'div' | 'footer';
  /** Note above the actions. */
  helper?: ReactNode;
  /** `row` places a pair side by side; size the buttons with their own `xstyle`. */
  layout?: 'stack' | 'row';
  /** Layout only: margins that bleed the bar past a page gutter. */
  xstyle?: StyleXStyles;
};

/** It reserves root scroll padding, so focused controls never hide behind it (WCAG 2.4.11). */
export function StickyActions({
  as: Element = 'div',
  helper,
  layout = 'stack',
  xstyle,
  children,
  ref,
  ...props
}: StickyActionsProps) {
  const bar = useRef<HTMLDivElement>(null);
  // The element always renders, so the ref is set before the handle is read.
  useImperativeHandle(ref, () => bar.current!, []);
  useRootScrollPadding(bar, 'scrollPaddingBlockEnd');
  return (
    <Element {...props} ref={bar} {...stylex.props(styles.bar, styles[layout], xstyle)}>
      {helper && <p {...stylex.props(styles.helper)}>{helper}</p>}
      {children}
    </Element>
  );
}
