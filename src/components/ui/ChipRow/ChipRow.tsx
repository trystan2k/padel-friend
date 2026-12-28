import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { Ref } from 'react';
import { styles } from './chip-row.styles';

type ChipRowProps = Omit<useRender.ComponentProps<'div'>, 'ref'> & {
  // The rendered element is not always a div.
  ref?: Ref<HTMLElement>;
  /** Layout only: the gutter, as inline padding and scroll padding. */
  xstyle?: StyleXStyles;
};

/** A row of chips that scrolls sideways and brings the focused one into view. */
export function ChipRow({ render, ref, xstyle, ...props }: ChipRowProps) {
  return useRender({
    defaultTagName: 'div',
    render,
    ref,
    props: mergeProps<'div'>(
      {
        ...stylex.props(styles.row, xstyle),
        onFocus: (event) => event.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      },
      props
    )
  });
}
