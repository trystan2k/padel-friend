import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode, HTMLAttributes } from 'react';
import { Icon, type IconName } from '../Icon/Icon';
import { styles } from './status-badge.styles';

// Pencil `success` is `positive` and `error` is `danger`; `provisional` looks like `warning`.
export type StatusBadgeTone =
  | 'positive'
  | 'highlight'
  | 'neutral'
  | 'muted'
  | 'warning'
  | 'danger'
  | 'guest'
  | 'provisional';

const toneStyles = {
  positive: styles.positive,
  highlight: styles.highlight,
  neutral: styles.neutral,
  muted: styles.muted,
  warning: styles.warning,
  danger: styles.danger,
  guest: styles.guest,
  provisional: styles.warning
};
export function StatusBadge({
  children,
  tone,
  appearance = 'badge',
  icon,
  xstyle,
  ...props
}: HTMLAttributes<HTMLElement> & {
  children: ReactNode;
  tone?: StatusBadgeTone;
  appearance?: 'badge' | 'emphasis' | 'summary';
  /** Decorative 14px leading icon; the text carries the meaning. */
  icon?: IconName;
  xstyle?: StyleXStyles;
}) {
  if (appearance === 'summary')
    return (
      <span {...props} {...stylex.props(styles.summary)}>
        {children}
      </span>
    );
  const toneStyle = toneStyles[tone ?? 'muted'];
  const content = (
    <>
      {icon && (
        <span {...stylex.props(styles.icon)}>
          <Icon name={icon} />
        </span>
      )}
      {children}
    </>
  );
  // Emphasis stays a bare <strong> unless a tone asks for the chip treatment.
  if (appearance === 'emphasis')
    return tone ? (
      <strong {...props} {...stylex.props(styles.badge, toneStyle, xstyle)}>
        {content}
      </strong>
    ) : (
      <strong {...props}>{content}</strong>
    );
  return (
    <span {...props} {...stylex.props(styles.badge, toneStyle, xstyle)}>
      {content}
    </span>
  );
}
