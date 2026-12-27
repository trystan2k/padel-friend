import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode, Ref } from 'react';
import { GlyphTile, type GlyphTileTone } from '../GlyphTile/GlyphTile';
import type { IconName } from '../Icon/Icon';
import { PageHeading } from '../PageHeading/PageHeading';
import { styles } from './status-intro.styles';

type StatusIntroProps = {
  icon: IconName;
  tone?: GlyphTileTone;
  title: ReactNode;
  body?: ReactNode;
  /** A `StatusBadge`. */
  pill?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  xstyle?: StyleXStyles;
};

/** Frame HrGs7: the outcome of a screen. The icon is decorative; the title carries the meaning. */
export function StatusIntro({
  icon,
  tone = 'green',
  title,
  body,
  pill,
  headingRef,
  xstyle
}: StatusIntroProps) {
  return (
    <div {...stylex.props(styles.root, xstyle)}>
      <GlyphTile size="xl" tone={tone} icon={icon} />
      <PageHeading
        title={title}
        body={body}
        {...(headingRef && { headingRef })}
        xstyle={styles.heading}
      />
      {pill}
    </div>
  );
}
