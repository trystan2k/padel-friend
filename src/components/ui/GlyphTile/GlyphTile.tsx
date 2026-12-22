import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '../Icon/Icon';
import { styles } from './glyph-tile.styles';

type GlyphTileProps = {
  size?: 'md' | 'lg';
  tone?: 'green' | 'amber' | 'neutral';
  /** A named icon: 20px in `md`, 22px in `lg`. */
  icon?: IconName;
  /** A short text glyph, or an element that sizes itself. */
  children?: ReactNode;
  /** Layout, or a foreground colour that differs from the tone's. */
  xstyle?: StyleXStyles;
};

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
        <span {...stylex.props(size === 'lg' ? styles.iconLg : styles.iconMd)}>
          <Icon name={icon} />
        </span>
      ) : (
        children
      )}
    </span>
  );
}
