import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useId, type ReactElement, type ReactNode } from 'react';
import { GlyphTile } from '../GlyphTile/GlyphTile';
import { Icon, type IconName } from '../Icon/Icon';
import { styles } from './list-row.styles';

type ListRowProps = {
  title: ReactNode;
  meta?: ReactNode;
  /** Decorative: a short text glyph or an icon. */
  glyph?: ReactNode;
  /** A named icon in the tile, in the tone's colour; replaces `glyph`. */
  icon?: IconName;
  tone?: 'green' | 'amber' | 'neutral';
  chevron?: boolean;
  /** The router `Link` or `button`, without children or styles. Defaults to a `button`. */
  render?: ReactElement<Record<string, unknown>>;
  /** Layout only: margins, dividers, grid placement. */
  xstyle?: StyleXStyles;
};

/** One navigable row. The title names it and the meta line describes it. */
export function ListRow({
  title,
  meta,
  glyph,
  icon,
  tone = 'neutral',
  chevron = true,
  render,
  xstyle
}: ListRowProps) {
  const titleId = useId();
  const metaId = useId();
  const hasMeta = meta !== undefined && meta !== null;
  return useRender({
    defaultTagName: 'button',
    render,
    props: {
      ...stylex.props(styles.row, xstyle),
      'aria-labelledby': titleId,
      'aria-describedby': hasMeta ? metaId : undefined,
      children: (
        <>
          {(icon !== undefined || glyph !== undefined) && (
            <GlyphTile tone={tone} icon={icon}>
              {glyph}
            </GlyphTile>
          )}
          <span {...stylex.props(styles.text)}>
            <span id={titleId} {...stylex.props(styles.title)}>
              {title}
            </span>
            {hasMeta && (
              <span id={metaId} {...stylex.props(styles.meta)}>
                {meta}
              </span>
            )}
          </span>
          {chevron && (
            <span aria-hidden="true" {...stylex.props(styles.chevron)}>
              <Icon name="chevron-right" />
            </span>
          )}
        </>
      )
    }
  });
}
