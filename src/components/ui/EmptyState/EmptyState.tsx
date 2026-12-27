import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { Children, type ReactNode, type Ref } from 'react';
import { Card } from '../Card/Card';
import { GlyphTile, type GlyphTileTone } from '../GlyphTile/GlyphTile';
import type { IconName } from '../Icon/Icon';
import { styles } from './empty-state.styles';

type EmptyStateProps = {
  icon: IconName;
  tone?: GlyphTileTone;
  title: string;
  body: ReactNode;
  /** The level that fits the page outline around the card. */
  headingLevel?: 1 | 2 | 3;
  /** Makes the heading focusable from code. */
  headingRef?: Ref<HTMLHeadingElement>;
  /** `alert` when the card replaces content after an action. */
  role?: 'alert';
  /** Up to two `Button` or `ButtonLink` elements with `size="md"`, secondary first. */
  actions?: ReactNode;
  xstyle?: StyleXStyles;
};

/** Frame e05Nm. */
export function EmptyState({
  icon,
  tone = 'green',
  title,
  body,
  headingLevel = 2,
  headingRef,
  role,
  actions,
  xstyle
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  const buttons = Children.toArray(actions);
  return (
    <Card role={role} xstyle={[styles.card, xstyle]}>
      <GlyphTile size="lg" tone={tone} icon={icon} />
      <Heading
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        {...stylex.props(styles.title)}
      >
        {title}
      </Heading>
      <p {...stylex.props(styles.body)}>{body}</p>
      {buttons.length > 0 && (
        <div {...stylex.props(styles.actions)}>
          {buttons.map((button, index) => (
            <div key={index} {...stylex.props(styles.action)}>
              {button}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
