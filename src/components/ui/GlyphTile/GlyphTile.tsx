import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '../Icon/Icon';
import { styles } from './glyph-tile.styles';

export type GlyphTileTone = 'green' | 'greenSolid' | 'amber' | 'red' | 'neutral';

type GlyphTileProps = {
  size?: 'md' | 'lg' | 'xl';
  tone?: GlyphTileTone;
  /** A named icon: 20px in `md`, 22px in `lg`, 26px in `xl`. */
  icon?: IconName;
  /** A short text glyph, or an element that sizes itself. */
  children?: ReactNode;
  /** Layout, or a foreground colour that differs from the tone's. */
  xstyle?: StyleXStyles;
};

const iconStyles = { md: styles.iconMd, lg: styles.iconLg, xl: styles.iconXl };

/** Decorative tile: the text next to it carries the meaning. */
export function GlyphTile({
  size = 'md',
  tone = 'neutral',
  icon,
  children,
  xstyle
}: GlyphTileProps) {
  return (
    <span aria-hidden="true" {...stylex.props(styles.tile, styles[size], styles[tone], xstyle)}>
      {icon ? (
        <span {...stylex.props(iconStyles[size])}>
          <Icon name={icon} />
        </span>
      ) : (
        children
      )}
    </span>
  );
}
