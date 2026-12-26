import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { styles } from './section-header.styles';

type SectionHeaderProps = {
  title: ReactNode;
  /** Heading level in the caller's outline. */
  level: 2 | 3 | 4;
  /** On the heading, so the section can use `aria-labelledby`. */
  id?: string;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
} & (
  | {
      /** A `TextLink` at the end of the row. */
      link?: ReactNode;
      tag?: never;
    }
  | {
      /** A short plain-text note at the end, such as "Optional". */
      tag: string;
      link?: never;
    }
);

export function SectionHeader({ title, level, id, link, tag, xstyle }: SectionHeaderProps) {
  const Heading = `h${level}` as const;
  return (
    <div {...stylex.props(styles.row, xstyle)}>
      <Heading id={id} {...stylex.props(styles.title)}>
        {title}
      </Heading>
      {link && <span {...stylex.props(styles.link)}>{link}</span>}
      {tag && <span {...stylex.props(styles.tag)}>{tag}</span>}
    </div>
  );
}
