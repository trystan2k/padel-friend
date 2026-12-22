import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { Ref } from 'react';
import { styles } from './card.styles';

type CardProps = Omit<useRender.ComponentProps<'div'>, 'ref'> & {
  // The rendered element is not always a div.
  ref?: Ref<HTMLElement>;
  xstyle?: StyleXStyles;
};

/** `render` swaps the element, so a section, article or list item keeps its semantics. */
export function Card({ render, ref, xstyle, ...props }: CardProps) {
  return useRender({
    defaultTagName: 'div',
    render,
    ref,
    props: mergeProps<'div'>(stylex.props(styles.card, xstyle), props)
  });
}
