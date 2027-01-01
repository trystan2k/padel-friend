import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { styles } from './hero-card.styles';

type HeroCardProps = Omit<useRender.ComponentProps<'div'>, 'ref'> & {
  /** Above the figure, such as a name and its status. */
  header?: ReactNode;
  /** The large lime figure, already formatted. Left out when there is none to show. */
  figure?: string;
  /** Beside the figure. */
  label?: ReactNode;
  /** Under the label. */
  detail?: ReactNode;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

/** The dark green card: one figure with its label, then whatever the caller draws under it. */
export function HeroCard({
  header,
  figure,
  label,
  detail,
  children,
  render,
  xstyle,
  ...props
}: HeroCardProps) {
  const hasHeading = Boolean(figure || label || detail);
  return useRender({
    defaultTagName: 'div',
    render,
    props: mergeProps<'div'>(stylex.props(styles.card, xstyle), {
      ...props,
      children: (
        <>
          {header}
          {hasHeading && (
            <div {...stylex.props(styles.heading)}>
              {figure && <span {...stylex.props(styles.figure)}>{figure}</span>}
              {(label || detail) && (
                <div {...stylex.props(styles.text)}>
                  {label && <span {...stylex.props(styles.label)}>{label}</span>}
                  {detail && <span {...stylex.props(styles.detail)}>{detail}</span>}
                </div>
              )}
            </div>
          )}
          {children}
        </>
      )
    })
  });
}
