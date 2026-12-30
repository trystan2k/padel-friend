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
  /** Full-width slot under the row, e.g. the outcome of the action. */
  children?: ReactNode;
};

export function CommunityCard({ name, meta, glyph, action, children }: CommunityCardProps) {
  return (
    <div {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.row)}>
        <GlyphTile size="lg" tone="green">
          {glyph}
        </GlyphTile>
        <div {...stylex.props(styles.info)}>
          <h2 {...stylex.props(styles.name)}>{name}</h2>
          <p {...stylex.props(styles.meta)}>{meta}</p>
        </div>
        {action && <div {...stylex.props(styles.action)}>{action}</div>}
      </div>
      {children}
    </div>
  );
}
