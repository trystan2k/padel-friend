import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { GlyphTile } from '../GlyphTile/GlyphTile';
import { styles } from './community-card.styles';

type CommunityCardProps = {
  name: string;
  meta: ReactNode;
  /** Decorative initial or symbol in the leading tile. */
  glyph: string;
  action?: ReactNode;
  /** A `StatusBadge` that takes the place of the action; the card keeps its height. */
  status?: ReactNode;
  /** 3 when the card sits under a section heading. */
  headingLevel?: 2 | 3;
  /** Full-width slot under the row, e.g. the outcome of the action. */
  children?: ReactNode;
};

export function CommunityCard({
  name,
  meta,
  glyph,
  action,
  status,
  headingLevel = 2,
  children
}: CommunityCardProps) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const trailing = status || action;
  return (
    <div {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.row)}>
        <GlyphTile size="lg" tone="green">
          {glyph}
        </GlyphTile>
        <div {...stylex.props(styles.info)}>
          <Heading {...stylex.props(styles.name)}>{name}</Heading>
          <p {...stylex.props(styles.meta)}>{meta}</p>
        </div>
        {trailing && <div {...stylex.props(styles.action)}>{trailing}</div>}
      </div>
      {children}
    </div>
  );
}
