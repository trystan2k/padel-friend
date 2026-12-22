import { Separator } from '@base-ui/react/separator';
import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { styles } from './divider.styles';

export function Divider({ label }: { label?: ReactNode }) {
  if (!label) return <Separator {...stylex.props(styles.rule)} />;
  // The label already says what separates the two groups, so the rules are decorative.
  return (
    <div {...stylex.props(styles.root)}>
      <Separator aria-hidden="true" {...stylex.props(styles.rule, styles.side)} />
      <span>{label}</span>
      <Separator aria-hidden="true" {...stylex.props(styles.rule, styles.side)} />
    </div>
  );
}
