import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useId, type ReactElement, type ReactNode } from 'react';
import { Icon } from '../Icon/Icon';
import { styles } from './list-row.styles';

type ListRowProps = {
  title: ReactNode;
  meta?: ReactNode;
  /** Decorative: a short text glyph or an icon. */
  glyph?: ReactNode;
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
          {glyph !== undefined && (
            <span aria-hidden="true" {...stylex.props(styles.glyph, styles[tone])}>
              {glyph}
            </span>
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
