import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { styles } from './section-header.styles';

type SectionHeaderProps = {
  title: ReactNode;
  /** Heading level in the caller's outline. */
  level: 2 | 3 | 4;
  /** On the heading, so the section can use `aria-labelledby`. */
  id?: string;
  /** Lets code move focus to the heading. */
  focusable?: boolean;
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

export function SectionHeader({
  title,
  level,
  id,
  focusable,
  link,
  tag,
  xstyle
}: SectionHeaderProps) {
  const Heading = `h${level}` as const;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const linkRef = useRef<HTMLSpanElement>(null);
  const [wrapped, setWrapped] = useState(false);
  const hasLink = Boolean(link);

  // CSS cannot tell that a flex item wrapped, so compare where the two ended up.
  useLayoutEffect(() => {
    const heading = titleRef.current;
    const end = linkRef.current;
    if (!hasLink || !heading || !end) return undefined;
    const measure = () => setWrapped(end.offsetTop >= heading.offsetTop + heading.offsetHeight / 2);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(heading);
    observer.observe(end);
    if (end.parentElement) observer.observe(end.parentElement);
    return () => observer.disconnect();
  }, [hasLink]);

  return (
    <div {...stylex.props(styles.row, xstyle)}>
      <Heading
        ref={titleRef}
        id={id}
        tabIndex={focusable ? -1 : undefined}
        {...stylex.props(styles.title)}
      >
        {title}
      </Heading>
      {link && (
        <span
          ref={linkRef}
          data-wrapped={wrapped || undefined}
          {...stylex.props(styles.link, wrapped && styles.linkWrapped)}
        >
          {link}
        </span>
      )}
      {tag && <span {...stylex.props(styles.tag)}>{tag}</span>}
    </div>
  );
}
