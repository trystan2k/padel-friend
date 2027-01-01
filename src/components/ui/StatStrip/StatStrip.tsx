import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { Card } from '../Card/Card';
import { styles } from './stat-strip.styles';

/** A value and what it is, such as "€8.50" and "per player". */
export type Stat = {
  value: string;
  label: string;
  /** The value keeps to one line, and its column widens, where the card is wide enough. */
  unbroken?: boolean;
};

type StatStripProps = {
  /** One to three facts; they share the width equally. */
  facts: readonly Stat[];
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

export function StatStrip({ facts, xstyle }: StatStripProps) {
  return (
    <Card xstyle={[styles.card, xstyle]}>
      <dl {...stylex.props(styles.list)}>
        {facts.map((fact, index) => (
          <div key={fact.label} {...stylex.props(styles.fact, index > 0 && styles.divided)}>
            {/* Read label first; drawn value first. */}
            <dt {...stylex.props(styles.label)}>{fact.label}</dt>
            <dd {...stylex.props(styles.value, fact.unbroken && styles.unbroken)}>{fact.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
