import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode, Ref } from 'react';
import { styles } from './page-heading.styles';

type PageHeadingProps = {
  title: ReactNode;
  body?: ReactNode;
  /** For screens that move focus to the heading. */
  headingRef?: Ref<HTMLHeadingElement>;
  headingId?: string;
  xstyle?: StyleXStyles;
};

/** Frame kiJQa: the page's one `h1`. A `TopBar` above it takes `titleAs="p"`. */
export function PageHeading({ title, body, headingRef, headingId, xstyle }: PageHeadingProps) {
  return (
    <div {...stylex.props(styles.root, xstyle)}>
      <h1 id={headingId} ref={headingRef} tabIndex={-1} {...stylex.props(styles.title)}>
        {title}
      </h1>
      {body && <p {...stylex.props(styles.body)}>{body}</p>}
    </div>
  );
}
