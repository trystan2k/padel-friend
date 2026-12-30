import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { Card } from '../Card/Card';
import { styles } from './fact-rows.styles';

export type FactRow = { key: string; label: ReactNode; value: ReactNode };

/** Frame Dqhpx: one card of named values, a hairline between rows. */
export function FactRows({ rows, ...props }: { rows: FactRow[]; 'aria-label'?: string }) {
  return (
    <Card {...props} render={<dl />} xstyle={styles.card}>
      {rows.map((row, index) => (
        <div key={row.key} {...stylex.props(styles.row, index > 0 && styles.divided)}>
          <dt {...stylex.props(styles.label)}>{row.label}</dt>
          <dd {...stylex.props(styles.value)}>{row.value}</dd>
        </div>
      ))}
    </Card>
  );
}
