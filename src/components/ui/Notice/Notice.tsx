import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode, Ref } from 'react';
import { styles } from './notice.styles';

export type NoticeTone = 'neutral' | 'success' | 'warning' | 'error';

const GLYPHS: Record<NoticeTone, string> = {
  neutral: 'i',
  success: '✓',
  warning: '!',
  error: '!'
};

type NoticeProps = Omit<useRender.ComponentProps<'div'>, 'ref'> & {
  tone: NoticeTone;
  /** Replaces the tone's glyph. Decorative: the message must carry the meaning. */
  glyph?: ReactNode;
  /** Controls under the message, e.g. a retry button. */
  action?: ReactNode;
  /** Puts the action beside the message (frame msRTg); it wraps under it when space is short. */
  actionAtEnd?: boolean;
  // The rendered element is not always a div.
  ref?: Ref<HTMLElement>;
  xstyle?: StyleXStyles;
};

/** Boxed message. It has no role of its own: the caller sets one when it must be announced. */
export function Notice({
  tone,
  glyph,
  action,
  actionAtEnd = false,
  children,
  render,
  ref,
  xstyle,
  ...props
}: NoticeProps) {
  return useRender({
    defaultTagName: 'div',
    render,
    ref,
    props: mergeProps<'div'>(stylex.props(styles.root, styles[tone], xstyle), {
      ...props,
      children: (
        <>
          <span aria-hidden="true" {...stylex.props(styles.glyph)}>
            {glyph ?? GLYPHS[tone]}
          </span>
          <div {...stylex.props(styles.body, actionAtEnd && styles.bodyRow)}>
            <div {...stylex.props(styles.message, actionAtEnd && styles.messageBeside)}>
              {children}
            </div>
            {action}
          </div>
        </>
      )
    })
  });
}
